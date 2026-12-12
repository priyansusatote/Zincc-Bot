package io.zincc.integrations;

import io.temporal.activity.*;
import io.temporal.workflow.*;
import io.temporal.client.*;
import io.temporal.worker.WorkerFactory;
import java.time.Duration;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.scheduling.annotation.Scheduled;

@Component
@Profile("agents & oidc")
public class ToolQueue {

	private static final String QUEUE = "zincc-tools-v1";

	private final ToolPlans plans;

	private WorkflowClient client;

	ToolQueue(ToolDesk desk) {
		plans = desk.plans;
	}

	@WorkflowInterface
	public interface Plan {

		@WorkflowMethod
		void run(String workspace, String actor, String id);

	}

	@ActivityInterface
	public interface Actions {

		@ActivityMethod
		boolean nextCall(String workspace, String actor, String id);

	}

	public static class Durable implements Plan {

		private final Actions actions = Workflow.newActivityStub(Actions.class, ActivityOptions.newBuilder()
			.setStartToCloseTimeout(Duration.ofMinutes(3))
			.setRetryOptions(
					io.temporal.common.RetryOptions.newBuilder().setMaximumInterval(Duration.ofSeconds(30)).build())
			.build());

		public void run(String workspace, String actor, String id) {
			while (actions.nextCall(workspace, actor, id)) {
				/* Each completed activity checkpoints one action. */ }
		}

	}

	public static class Worker implements Actions {

		private final ToolPlans plans;

		Worker(ToolPlans plans) {
			this.plans = plans;
		}

		public boolean nextCall(String workspace, String actor, String id) {
			try {
				return plans.advance(new IntegrationStore.Scope(UUID.fromString(workspace), UUID.fromString(actor)),
						UUID.fromString(id));
			}
			catch (org.springframework.web.server.ResponseStatusException ex) {
				if (ex.getStatusCode().value() == 404)
					return false;
				throw new IllegalStateException("Plan unavailable");
			}
			catch (RuntimeException ex) {
				throw new IllegalStateException("Plan checkpoint unavailable");
			}
		}

	}

	public void register(WorkflowClient client, WorkerFactory factory) {
		this.client = client;
		var worker = factory.newWorker(QUEUE,
				io.temporal.worker.WorkerOptions.newBuilder().setMaxConcurrentActivityExecutionSize(4).build());
		worker.registerWorkflowImplementationTypes(Durable.class);
		worker.registerActivitiesImplementations(new Worker(plans));
	}

	@Scheduled(fixedDelay = 1500)
	void dispatch() {
		if (client == null)
			return;
		for (var w : plans.pending()) {
			var options = WorkflowOptions.newBuilder()
				.setWorkflowId("zincc-tools-" + w.id())
				.setTaskQueue(QUEUE)
				.setWorkflowIdReusePolicy(
						io.temporal.api.enums.v1.WorkflowIdReusePolicy.WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE)
				.build();
			try {
				var stub = client.newWorkflowStub(Plan.class, options);
				WorkflowClient.start(stub::run, w.workspace().toString(), w.owner().toString(), w.id().toString());
			}
			catch (WorkflowExecutionAlreadyStarted already) {
				/* Admission is idempotent. */}
			catch (WorkflowServiceException unavailable) {
				return;
			}
		}
	}

}
