package io.zincc.integrations;

import java.util.*;
import java.time.*;
import javax.sql.DataSource;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;
import static io.zincc.integrations.IntegrationStore.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import io.zincc.model.ModelGateway;
import reactor.core.publisher.Mono;
import org.springframework.transaction.support.TransactionSynchronizationManager;

class IntegrationStoreTest {

	@Test
	void permissionedJobsAndCheckpointsSurviveRestart() throws Exception {
		try (var pg = EmbeddedPostgres.builder().setServerConfig("listen_addresses", "127.0.0.1").start()) {
			var admin = new JdbcTemplate(pg.getPostgresDatabase());
			admin.execute("CREATE ROLE zincc_reader NOLOGIN");
			admin.execute("CREATE ROLE integration_runtime LOGIN IN ROLE zincc_reader");
			Flyway.configure().dataSource(pg.getPostgresDatabase()).defaultSchema("zincc").load().migrate();
			var org = UUID.randomUUID();
			var ws = UUID.randomUUID();
			var who = UUID.randomUUID();
			var other = UUID.randomUUID();
			admin.update("INSERT INTO zincc.organization VALUES(?)", org);
			admin.update("INSERT INTO zincc.workspace VALUES(?,?,'Test')", ws, org);
			admin.update("INSERT INTO zincc.principal VALUES(?),(?)", who, other);
			admin.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner'),(?,?,'member')", ws, who, ws,
					other);
			DataSource source = pg.getDatabase("integration_runtime", "postgres");
			var json = new JsonMapper();
			var env = new MockEnvironment().withProperty("ZINCC_CONNECTION_KEY", "45".repeat(32))
				.withProperty("ZINCC_GOOGLE_CLIENT_ID", "test")
				.withProperty("ZINCC_GOOGLE_CLIENT_SECRET", "test");
			var provider = new ProviderClient(env, json);
			var store = new IntegrationStore(source, provider, env, json);
			var alice = new Scope(ws, who);
			var bob = new Scope(ws, other);
			var mail = store.add(alice, "gmail", "First account", "", true, null);
			var second = store.add(alice, "gmail", "Second account", "", true, null);
			var live = store.add(alice, "gmail", "Encrypted test", "", false,
					new ProviderClient.Grant("test-refresh-token", ProviderClient.GMAIL, ""));
			assertThat(admin.queryForObject("SELECT secret FROM zincc.feed WHERE id=?", String.class, live))
				.doesNotContain("test-refresh-token");
			store.revoke(alice, live);
			assertThat(store.sync(alice, mail, true)).isFalse();
			assertThat(store.scoped(alice, () -> store.summaries(mail))).isEmpty();
			assertThat(store.scoped(alice, store::feeds)).filteredOn(f -> f.id().equals(mail))
				.extracting(Feed::itemCount)
				.containsExactly(1L);
			var restarted = new IntegrationStore(source, provider, env, json);
			assertThat(restarted.sync(alice, mail, true)).isTrue();
			assertThat(store.scoped(alice, () -> store.summaries(mail))).hasSize(2);
			assertThat(store.scoped(alice, () -> store.summaries(second))).isEmpty();
			assertThat(store.scoped(bob, store::feeds)).isEmpty();
			assertThatThrownBy(() -> store.revoke(bob, mail)).hasMessageContaining("404");
			var tool = new BriefingTool(env, json) {
				@Override
				String run(List<String> lines) {
					return String.join("\n", lines);
				}
			};
			var jobs = new Routines(store, tool, null);
			var v1 = store.skill("briefing", 1);
			var v2 = store.skill("briefing", 2);
			var schedules = new BriefingSchedules(store, jobs);
			var draft = new BriefingSchedules.Draft(UUID.randomUUID(), "Morning", "08:30", "Asia/Kolkata",
					List.of(mail), 2, v2.digest());
			assertThat(schedules.directory(alice).installed()).isFalse();
			assertThatThrownBy(() -> schedules.save(bob, draft)).hasMessageContaining("409");
			assertThat(schedules.directory(bob).installed()).isFalse();
			assertThat(schedules.save(alice, draft)).isEqualTo(draft.id());
			assertThat(schedules.save(alice, draft)).isEqualTo(draft.id());
			assertThatThrownBy(() -> schedules.save(alice, new BriefingSchedules.Draft(draft.id(), "Different", "08:30",
					"Asia/Kolkata", List.of(mail), 2, v2.digest())))
				.hasMessageContaining("409");
			assertThat(schedules.directory(alice).schedules()).singleElement().satisfies(scheduled -> {
				assertThat(scheduled.nextTime()).isAfter(Instant.now());
				assertThat(scheduled.sample()).isTrue();
			});
			assertThat(schedules.directory(bob).schedules()).isEmpty();
			admin.update("UPDATE zincc.routine SET next_time=now()-interval '1 minute' WHERE id=?", draft.id());
			jobs.daily(alice, draft.id());
			jobs.daily(alice, draft.id());
			var dueJob = admin.queryForObject("SELECT id FROM zincc.routine_run WHERE routine_id=?", UUID.class,
					draft.id());
			String workerImage = System.getenv("ZINCC_TEST_BRIEFING_IMAGE");
			var dueWorker = workerImage == null ? jobs : new Routines(restarted,
					new BriefingTool(new MockEnvironment().withProperty("zincc.knowledge.image", workerImage), json),
					null);
			dueWorker.execute(alice, dueJob);
			assertThat(store.scoped(alice, () -> jobs.history(draft.id()))).singleElement().satisfies(result -> {
				assertThat(result.get("state")).isEqualTo("complete");
				assertThat(result.get("receipt").toString()).contains("Invoice ready");
			});
			var model = mock(ModelGateway.class);
			var repo = mock(GithubIssueApi.class);
			var route = new ModelGateway.Route("test-free", "OPENROUTER", "openrouter/free",
					Set.of(ModelGateway.Capability.TEXT), 4096);
			when(model.routes()).thenReturn(List.of(route));
			when(repo.discover())
				.thenReturn(Optional.of(new ChatDiscovery.Target("github", "pinned", "demo/repo", false, true)));
			when(repo.openForBriefing(alice, "pinned")).thenReturn(
					List.of(new GithubBroker.Issue("Release blocked", "https://github.com/demo/repo/issues/9")));
			when(model.text(eq("test-free"), anyString())).thenAnswer(inv -> {
				assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
				assertThat((String) inv.getArgument(1)).contains("Release blocked", "Invoice ready")
					.doesNotContain("First account", "demo/repo");
				return Mono.just(new ModelGateway.Result(route, """
						{"items":[{"index":2,"urgent":true,"reason":"Release blocked","draft":"Which step failed?"}]}
						""", null, "stop"));
			});
			var morning = new MorningAgent(store, repo, model, json, null);
			jobs.morningAgent(morning);
			store.install(alice, "briefing", 1, v1.digest(), Set.copyOf(v1.permissions()));
			var old = jobs.create(alice,
					new Routines.Create("Previous", "briefing", 1, "daily", "UTC", "07:00", List.of(mail), null, null));
			assertThat(schedules.directory(alice).upgrade()).isEqualTo(v2);
			var agent = new BriefingSchedules.Draft(UUID.randomUUID(), "Daily triage", "08:00", "UTC", List.of(mail), 2,
					v2.digest(), "test-free", "pinned", v1.digest());
			assertThatThrownBy(
					() -> schedules
						.save(alice,
								new BriefingSchedules.Draft(agent.id(), agent.name(), agent.time(), agent.zone(),
										agent.feeds(), 2, v2.digest(), "test-free", "pinned")))
				.hasMessageContaining("409");
			assertThat(admin.queryForObject("SELECT paused FROM zincc.routine WHERE id=?", Boolean.class, old))
				.isFalse();
			assertThat(schedules.save(alice, agent)).isEqualTo(agent.id());
			assertThat(admin.queryForObject("SELECT paused FROM zincc.routine WHERE id=?", Boolean.class, old))
				.isTrue();
			admin.update("DELETE FROM zincc.routine WHERE id=?", old);
			assertThat(schedules.save(alice, agent)).isEqualTo(agent.id());
			assertThatThrownBy(() -> schedules.save(alice, new BriefingSchedules.Draft(agent.id(), agent.name(),
					agent.time(), agent.zone(), agent.feeds(), 2, v2.digest(), "test-free", null)))
				.hasMessageContaining("409");
			admin.update("UPDATE zincc.routine SET next_time=now()-interval '1 minute' WHERE id=?", agent.id());
			jobs.daily(alice, agent.id());
			var reviewId = admin.queryForObject("SELECT id FROM zincc.routine_run WHERE routine_id=?", UUID.class,
					agent.id());
			jobs.execute(alice, reviewId);
			jobs.execute(alice, reviewId);
			verify(model, times(1)).text(anyString(), anyString());
			assertThat(store.scoped(alice, () -> jobs.history(agent.id())).toString()).contains("Which step failed?",
					"issues/9");
			assertThat(store.scoped(bob, () -> jobs.history(agent.id()))).isEmpty();
			when(repo.discover()).thenReturn(Optional.empty());
			assertThatThrownBy(() -> store.scoped(alice, () -> jobs.history(agent.id()))).hasMessageContaining("409");
			admin.update("DELETE FROM zincc.routine WHERE id=?", agent.id());
			store.install(alice, v1.name(), 1, v1.digest(), Set.of("gmail"));
			assertThatThrownBy(() -> store.install(alice, v2.name(), 2, v2.digest(), Set.of("gmail")))
				.hasMessageContaining("409");
			var routine = jobs.create(alice,
					new Routines.Create("Daily", "briefing", 1, "daily", "UTC", "08:00", List.of(mail), null, null));
			var attempt = UUID.randomUUID();
			jobs.command(alice, routine, "run", attempt);
			jobs.command(alice, routine, "run", attempt);
			var job = admin.queryForObject("SELECT id FROM zincc.routine_run WHERE routine_id=?", UUID.class, routine);
			new Routines(restarted, tool, null).execute(alice, job);
			jobs.execute(alice, job);
			assertThat(store.scoped(alice, jobs::history).getFirst().get("receipt").toString())
				.contains("Invoice ready");
			assertThat(store.scoped(alice, () -> jobs.history(routine))).singleElement()
				.satisfies(r -> assertThat(r.get("receipt").toString()).contains("Invoice ready"));
			assertThat(store.scoped(bob, () -> jobs.history(routine))).isEmpty();
			store.install(alice, v2.name(), 2, v2.digest(), Set.copyOf(v2.permissions()));
			assertThatThrownBy(() -> jobs.command(alice, routine, "resume", null)).hasMessageContaining("409");
			store.install(alice, v1.name(), 1, v1.digest(), Set.of("gmail"));
			jobs.command(alice, routine, "resume", null);
			admin.update("UPDATE zincc.routine SET next_time=now()-interval '3 days' WHERE id=?", routine);
			jobs.daily(alice, routine);
			jobs.daily(alice, routine);
			assertThat(admin.queryForObject("SELECT count(*) FROM zincc.routine_run WHERE routine_id=?", Integer.class,
					routine))
				.isEqualTo(2);
			jobs.command(alice, routine, "pause", null);
			assertThat(
					admin.queryForObject("SELECT count(*) FROM zincc.routine_run WHERE state='queued'", Integer.class))
				.isZero();
			var event = jobs.create(alice,
					new Routines.Create("Changes", "briefing", 1, "event", "UTC", "08:00", List.of(mail), null, null));
			store.signal(alice, mail, "ev1");
			store.signal(alice, mail, "ev1");
			assertThat(admin.queryForObject("SELECT count(*) FROM zincc.feed_signal", Integer.class)).isOne();
			var eventId = UUID.randomUUID();
			store.sampleEvent(alice, mail, eventId);
			store.sampleEvent(alice, mail, eventId);
			store.sync(alice, mail, true);
			store.sync(alice, mail, true);
			assertThat(admin.queryForObject("SELECT count(*) FROM zincc.routine_run WHERE routine_id=?", Integer.class,
					event))
				.isOne();
			// An unavailable second account stays visible as a partial source.
			var partial = jobs.create(alice, new Routines.Create("Partial", "briefing", 1, "daily", "UTC", "09:00",
					List.of(mail, second), null, null));
			jobs.command(alice, partial, "run", UUID.randomUUID());
			var partialId = admin.queryForObject("SELECT id FROM zincc.routine_run WHERE routine_id=?", UUID.class,
					partial);
			jobs.execute(alice, partialId);
			var partialReceipt = store.scoped(alice, jobs::history).getFirst();
			assertThat(partialReceipt.get("state")).isEqualTo("partial");
			assertThat(partialReceipt.get("receipt").toString()).contains("Invoice ready",
					"Second account · source unavailable");

			// Model an expired history cursor, then a full snapshot in which a previously
			// cited message disappeared.
			var responses = new java.util.ArrayDeque<Object>();
			responses.add(new ProviderClient.Page(
					List.of(new ProviderClient.Item("old", "Previously permitted", "1", false)), "", "", "h1", true));
			responses.add(new ProviderClient.Failure("gone", 300));
			responses.add(new ProviderClient.Page(
					List.of(new ProviderClient.Item("new", "Current subject", "2", false)), "", "", "h2", true));
			var scripted = new ProviderClient(env, json) {
				@Override
				Page fetch(String provider, String resource, String secret, String cursor, String page, String anchor) {
					assertThat(secret).isEqualTo("private-refresh");
					var response = responses.removeFirst();
					if (response instanceof Failure f) {
						assertThat(cursor).isEqualTo("h1");
						throw f;
					}
					assertThat(cursor).isEmpty();
					return (Page) response;
				}
			};
			var realStore = new IntegrationStore(source, scripted, env, json);
			var tracked = realStore.add(alice, "gmail", "History test", "", false,
					new ProviderClient.Grant("private-refresh", ProviderClient.GMAIL, ""));
			assertThat(realStore.sync(alice, tracked, true)).isTrue();
			var snapshot = jobs.create(alice, new Routines.Create("Snapshot", "briefing", 1, "daily", "UTC", "07:00",
					List.of(tracked), null, null));
			jobs.command(alice, snapshot, "run", UUID.randomUUID());
			var snapshotId = admin.queryForObject("SELECT id FROM zincc.routine_run WHERE routine_id=?", UUID.class,
					snapshot);
			jobs.execute(alice, snapshotId);
			assertThat(store.scoped(alice, jobs::history).toString()).contains("Previously permitted");
			assertThat(realStore.sync(alice, tracked, true)).isFalse();
			assertThat(store.scoped(alice, jobs::history).toString()).doesNotContain("Previously permitted");
			assertThat(realStore.sync(alice, tracked, true)).isTrue();
			assertThat(realStore.scoped(alice, () -> realStore.summaries(tracked))).extracting(Summary::summary)
				.containsExactly("Current subject");
			assertThat(store.scoped(alice, jobs::history).toString()).doesNotContain("Previously permitted");
			store.revoke(alice, mail);
			assertThat(store.scoped(alice, () -> jobs.history(routine)).toString()).doesNotContain("Invoice ready");
			assertThat(store.scoped(alice, jobs::history).toString()).doesNotContain("Invoice ready");
			assertThat(store.scoped(alice, () -> store.summaries(mail))).isEmpty();
			admin.update("DELETE FROM zincc.workspace_membership WHERE principal_id=?", who);
			assertThat(store.db.queryForList("SELECT * FROM zincc.integration_due()")).isEmpty();
			assertThatThrownBy(() -> store.scoped(alice, store::feeds)).hasMessageContaining("404");
		}
	}

}
