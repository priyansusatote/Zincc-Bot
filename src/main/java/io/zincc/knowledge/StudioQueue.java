package io.zincc.knowledge;

import io.temporal.activity.*;
import io.temporal.client.*;
import io.temporal.common.RetryOptions;
import io.temporal.workflow.*;
import io.temporal.worker.*;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import javax.sql.DataSource;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

@Component
@Profile("knowledge")
public class StudioQueue {

	static final String QUEUE = "zincc-media-v1";

	public record Job(UUID workspace, UUID owner, UUID project, int revision, UUID attempt) {
	}

	public record Status(UUID attempt, String state) {
	}

	@WorkflowInterface
	public interface Render {

		@WorkflowMethod
		void run(Job job);

	}

	@ActivityInterface
	public interface Task {

		@ActivityMethod
		void encode(Job job);

		@ActivityMethod
		void fail(Job job);

	}

	public static class Durable implements Render {

		private final Task task = Workflow.newActivityStub(Task.class,
				ActivityOptions.newBuilder()
					.setScheduleToCloseTimeout(Duration.ofMinutes(4))
					.setStartToCloseTimeout(Duration.ofSeconds(45))
					.setRetryOptions(RetryOptions.newBuilder().setMaximumAttempts(3).build())
					.build());

		public void run(Job job) {
			try {
				task.encode(job);
			}
			catch (io.temporal.failure.ActivityFailure failure) {
				task.fail(job);
				throw failure;
			}
		}

	}

	private final KnowledgeStore store;

	private final JdbcTemplate db;

	private final JsonMapper json;

	private volatile WorkflowClient client;

	StudioQueue(KnowledgeStore store, DataSource source, JsonMapper json) {
		this.store = store;
		this.db = new JdbcTemplate(source);
		this.json = json;
	}

	public void register(WorkflowClient client, WorkerFactory factory) {
		var worker = factory.newWorker(QUEUE,
				WorkerOptions.newBuilder().setMaxConcurrentActivityExecutionSize(2).build());
		worker.registerWorkflowImplementationTypes(Durable.class);
		worker.registerActivitiesImplementations(new Encoder(this));
		this.client = client;
	}

	public static final class Encoder implements Task {

		private final StudioQueue queue;

		Encoder(StudioQueue queue) {
			this.queue = queue;
		}

		public void encode(Job job) {
			queue.encode(job);
		}

		public void fail(Job job) {
			queue.finish(job, "failed", null);
		}

	}

	private static KnowledgeStore.Scope scope(Job j) {
		return new KnowledgeStore.Scope(j.workspace(), j.owner());
	}

	private static final String KEY = "project=? AND revision=? AND profile=?";

	Status status(KnowledgeStore.Scope s, UUID project, int revision) {
		return store.scoped(s,
				() -> db
					.query("SELECT attempt,state FROM zincc.studio_render WHERE " + KEY,
							(r, n) -> new Status(r.getObject(1, UUID.class), r.getString(2)), project, revision,
							StudioAnimation.PROFILE)
					.stream()
					.findFirst()
					.orElseThrow(KnowledgeStore::missing));
	}

	Status start(KnowledgeStore.Scope s, UUID project, int revision) {
		if (client == null)
			throw new org.springframework.web.server.ResponseStatusException(
					org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "Media worker unavailable");
		var status = store.scoped(s, () -> {
			db.queryForMap("SELECT pg_advisory_xact_lock(hashtextextended(?,72))", s.toString());
			if (!Boolean.TRUE.equals(db.queryForObject(
					"SELECT EXISTS(SELECT 1 FROM zincc.studio_revision WHERE project=? AND revision=?)", Boolean.class,
					project, revision)))
				throw KnowledgeStore.missing();
			if (!Boolean.TRUE
				.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM zincc.studio_render WHERE " + KEY + ")",
						Boolean.class, project, revision, StudioAnimation.PROFILE))
					&& db.queryForObject("SELECT count(*) FROM zincc.studio_render", Integer.class) >= 64)
				throw KnowledgeStore.bad("Render limit reached");
			db.update(
					"""
							INSERT INTO zincc.studio_render(workspace_id,owner_id,project,revision,profile,attempt,state) VALUES(?,?,?,?,?,?,'queued')
							ON CONFLICT(workspace_id,owner_id,project,revision,profile) DO UPDATE SET attempt=excluded.attempt,state='queued',result=null
							WHERE studio_render.state IN ('cancelled','failed')
							""",
					s.workspace(), s.principal(), project, revision, StudioAnimation.PROFILE, UUID.randomUUID());
			return status(s, project, revision);
		});
		if (status.state().equals("queued")) {
			var wf = client.newWorkflowStub(Render.class, WorkflowOptions.newBuilder()
				.setWorkflowId("studio-" + status.attempt())
				.setTaskQueue(QUEUE)
				.setWorkflowIdReusePolicy(
						io.temporal.api.enums.v1.WorkflowIdReusePolicy.WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE)
				.build());
			try {
				WorkflowClient.start(wf::run,
						new Job(s.workspace(), s.principal(), project, revision, status.attempt()));
			}
			catch (WorkflowExecutionAlreadyStarted existing) {
				/* Resubmission after lost acknowledgement. */}
			catch (io.temporal.client.WorkflowServiceException unavailable) {
				throw new org.springframework.web.server.ResponseStatusException(
						org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "Retry to dispatch the saved render");
			}
		}
		return status;
	}

	void cancel(KnowledgeStore.Scope s, UUID project, int revision, UUID attempt) {
		finish(new Job(s.workspace(), s.principal(), project, revision, attempt), "cancelled", null);
	}

	void encode(Job job) {
		var s = scope(job);
		var src = store
			.scoped(s,
					() -> db.query("SELECT source::text FROM zincc.studio_revision WHERE project=? AND revision=?",
							(r, n) -> json.readValue(r.getString(1), StudioSource.class), job.project(), job.revision())
						.stream()
						.findFirst()
						.orElseThrow(KnowledgeStore::missing));
		try {
			byte[] bytes = StudioAnimation.render(src, () -> {
				var current = status(s, job.project(), job.revision());
				return current.attempt().equals(job.attempt()) && current.state().equals("queued");
			});
			finish(job, "complete", bytes);
		}
		catch (CancellationException cancelled) {
			/* A later attempt or cancellation owns the row. */}
		catch (java.io.IOException ex) {
			throw new java.io.UncheckedIOException(ex);
		}
	}

	private void finish(Job j, String state, byte[] bytes) {
		store.scoped(scope(j),
				() -> db.update(
						"UPDATE zincc.studio_render SET state=?,result=? WHERE " + KEY
								+ " AND state='queued' AND attempt=?",
						state, bytes, j.project(), j.revision(), StudioAnimation.PROFILE, j.attempt()));
	}

	byte[] bytes(KnowledgeStore.Scope s, UUID project, int revision) {
		return store.scoped(s,
				() -> db
					.query("SELECT result FROM zincc.studio_render WHERE " + KEY + " AND state='complete'",
							(r, n) -> r.getBytes(1), project, revision, StudioAnimation.PROFILE)
					.stream()
					.findFirst()
					.orElseThrow(KnowledgeStore::missing));
	}

}
