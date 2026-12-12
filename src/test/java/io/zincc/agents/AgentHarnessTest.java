package io.zincc.agents;

import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import io.zincc.model.ModelGateway;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import tools.jackson.databind.json.JsonMapper;
import reactor.core.publisher.Mono;
import static io.zincc.agents.AgentStore.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AgentHarnessTest {

	EmbeddedPostgres pg;

	JdbcTemplate admin;

	AgentStore store;

	AgentEngine engine;

	TasksConnector tasks;

	ModelGateway models;

	JsonMapper json = new JsonMapper();

	UUID workspace = UUID.randomUUID(), owner = UUID.randomUUID(), other = UUID.randomUUID(), agent;

	Scope s = new Scope(workspace, owner);

	@BeforeAll
	void database() throws Exception {
		pg = EmbeddedPostgres.builder().setServerConfig("listen_addresses", "127.0.0.1").start();
		admin = new JdbcTemplate(pg.getPostgresDatabase());
		admin.execute("CREATE ROLE zincc_reader NOLOGIN");
		admin.execute("CREATE ROLE runtime LOGIN IN ROLE zincc_reader");
		Flyway.configure().dataSource(pg.getPostgresDatabase()).defaultSchema("zincc").load().migrate();
		var org = UUID.randomUUID();
		admin.update("INSERT INTO zincc.organization VALUES(?)", org);
		admin.update("INSERT INTO zincc.principal VALUES(?),(?)", owner, other);
		admin.update("INSERT INTO zincc.workspace VALUES(?,?,'Private')", workspace, org);
		admin.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner'),(?,?,'member')", workspace, owner,
				workspace, other);
	}

	@AfterAll
	void close() throws Exception {
		if (pg != null)
			pg.close();
	}

	@BeforeEach
	void setup() {
		tasks = mock(TasksConnector.class);
		models = mock(ModelGateway.class);
		when(tasks.configured(s)).thenReturn(true);
		when(tasks.resource()).thenReturn("list-a");
		when(tasks.reference()).thenReturn("test-grant");
		when(models.routes()).thenReturn(List
			.of(new ModelGateway.Route("model", "test", "v1", java.util.Set.of(ModelGateway.Capability.TEXT), 128)));
		store = new AgentStore(pg.getDatabase("runtime", "postgres"), tasks, models);
		engine = new AgentEngine(store, tasks, models, json);
		agent = UUID.randomUUID();
		store.save(s, agent, definition(0, true, null));
		store.connect(s, true);
	}

	Definition definition(int version, boolean write, UUID delegate) {
		return new Definition("Daily", "Help with tasks", "model", true, write, delegate, version);
	}

	@Test
	void replayAtQuotaKeepsReceiptAndDeniedRunCreatesNoOutbox() {
		admin.update("""
				INSERT INTO zincc.workspace_operations(workspace_id,daily_run_limit) VALUES(?,1)
				ON CONFLICT(workspace_id) DO UPDATE SET daily_run_limit=workspace_operations.admitted+1
				""", workspace);
		try {
			var command = new Start(UUID.randomUUID(), "Quota check", "list");
			assertThat(store.start(s, agent, command)).isEqualTo(command.requestId());
			assertThat(store.start(s, agent, command)).isEqualTo(command.requestId());
			var rejected = new Start(UUID.randomUUID(), "Another run", "list");
			assertThatThrownBy(() -> store.start(s, agent, rejected)).isInstanceOfSatisfying(
					org.springframework.web.server.ResponseStatusException.class,
					error -> assertThat(error.getStatusCode().value()).isEqualTo(429));
			assertThat(admin.queryForObject("SELECT count(*) FROM zincc.agent_outbox WHERE run_id=?", Integer.class,
					rejected.requestId()))
				.isZero();
			assertThatThrownBy(
					() -> store.scoped(s, () -> store.db.queryForList("SELECT * FROM zincc.workspace_admin_event")))
				.isInstanceOf(org.springframework.dao.DataAccessException.class);
		}
		finally {
			admin.update("UPDATE zincc.workspace_operations SET daily_run_limit=NULL WHERE workspace_id=?", workspace);
		}
	}

	@Test
	void conversationIsPrivatePinnedResettableAndBudgeted() {
		when(models.text(eq("model"), anyString()))
			.thenAnswer(i -> Mono.just(new ModelGateway.Result(models.routes().getFirst(),
					"{\"action\":\"finish\",\"value\":\"Blue jay\"}", null, "stop")));
		var first = store.start(s, agent, new Start(UUID.randomUUID(), "Name the bird", "thread"));
		assertThatThrownBy(() -> start("thread")).hasMessageContaining("409");
		assertThat(tick(first)).isEqualTo("completed");
		var command = new Start(UUID.randomUUID(), "What color?", "compact", 1);
		var follow = store.start(s, agent, command);
		assertThat(tick(follow)).isEqualTo("completed");
		verify(models).text(eq("model"), contains("Blue jay"));
		assertThat(store.start(s, agent, command)).isEqualTo(follow);
		assertThat(store.inbox(s, agent).context().recent().turns()).isEqualTo(2);
		var trace = new RunTrace(store);
		assertThat(trace.snapshot(s, follow)).extracting(RunTrace.Event::event)
			.containsExactly("queued", "running", "history", "model", "completed");
		assertThatThrownBy(() -> trace.snapshot(new Scope(workspace, other), follow)).hasMessageContaining("404");
		var fresh = start("fresh");
		assertThat(tick(fresh)).isEqualTo("completed");
		assertThat(store.inbox(s, agent).context().recent().turns()).isEqualTo(1);
		store.save(s, agent, definition(1, true, other));
		assertThat(store.inbox(s, agent).context().recent().turns()).isZero();
		assertThat(store.inbox(new Scope(workspace, other), agent).context().recent().turns()).isZero();
		for (var id : List.of(first, follow, fresh))
			store.dispatched(new Work(workspace, owner, id));
	}

	@Test
	void nativeThreadWithoutToolsUsesRealChatRolesAndNeverParsesActions() {
		store.save(s, agent, new Definition("Editor", "Edit briefly", "model", false, false, null, 1));
		var result = new ModelGateway.Result(models.routes().getFirst(), "Plain English", null, "stop");
		when(models.answer(eq("model"), any())).thenReturn(Mono.just(result));
		var first = start("thread");
		assertThat(tick(first)).isEqualTo("completed");
		var second = start("compact");
		assertThat(tick(second)).isEqualTo("completed");
		verify(models).answer(eq("model"),
				argThat(i -> i.history().equals(List.of(new ModelGateway.Exchange("Buy apples", "Plain English")))));
		verify(models, never()).text(any(), any());
		store.dispatched(new Work(workspace, owner, first));
		store.dispatched(new Work(workspace, owner, second));
	}

	@Test
	void compactPreservesLatestTurnAndHandlesEscapedOversizedInputs() {
		var latest = new ThreadContext.Turn("Latest", "Answer");
		var huge = new ThreadContext.Turn("\n".repeat(1900), "💡".repeat(990));
		var batch = ThreadContext.pack(List.of(latest, huge), 1800);
		assertThat(batch.meter().trimmed()).isTrue();
		assertThat(batch.history()).contains("Latest").doesNotContain("💡");
		var clipped = ThreadContext.pack(List.of(huge), 1800);
		assertThat(clipped.meter().characters()).isEqualTo(clipped.history().length()).isLessThanOrEqualTo(1800);
		assertThat(json.readTree(clipped.history()).size()).isEqualTo(1);
	}

	@Test
	void automaticReviewsJoinOnceAndRetainAttribution() {
		for (var topic : List.of("contract", "payment")) {
			store.save(s, UUID.randomUUID(), new Definition(topic, "Review " + topic, "model", false, false, null, 0));
		}
		var request = new Start(UUID.randomUUID(), "Review contract payment", "auto-team", 1);
		UUID id = store.start(s, agent, request);
		assertThat(store.start(s, agent, request)).isEqualTo(id);
		assertThat(tick(id)).isEqualTo("joining");
		var children = store.scoped(s, () -> store.teams.members(id));
		assertThat(children).hasSize(2);
		when(models.text(eq("model"), anyString())).thenAnswer(i -> {
			String prompt = i.getArgument(1);
			if (prompt.contains("Reviews (JSON)")) {
				assertThat(prompt).contains("contract fact", "payment fact");
				return Mono.just(new ModelGateway.Result(models.routes().getFirst(), "Merged answer", null, "stop"));
			}
			return Mono.just(new ModelGateway.Result(models.routes().getFirst(),
					prompt.contains("Role: Review contract") ? "contract fact" : "payment fact", null, "stop"));
		});
		for (var child : children) {
			assertThat(tick(child.childId())).isEqualTo("completed");
			store.dispatched(new Work(workspace, owner, child.childId()));
		}
		assertThat(tick(id)).isEqualTo("completed");
		assertThat(tick(id)).isEqualTo("completed");
		assertThat(run(id).outcome()).isEqualTo("Merged answer");
		verify(models, times(3)).text(anyString(), anyString());
		verify(models).text(eq("model"), contains("strongest solution"));
		verify(models).text(eq("model"), contains("stress-test assumptions"));
		var events = new RunTrace(store).snapshot(s, id);
		assertThat(events).extracting(RunTrace.Event::slot).contains(0, 1, 2);
		assertThat(events).extracting(RunTrace.Event::event)
			.containsSubsequence("delegated", "review", "synthesis", "completed");
		assertThat(events.toString()).doesNotContain("Merged answer", "payment fact");
		store.dispatched(new Work(workspace, owner, id));
	}

	@Test
	void threeSpecialistsReceiveDistinctAssignmentsAndJoin() {
		for (var name : List.of("analyst", "architect", "tester"))
			store.save(s, UUID.randomUUID(), new Definition(name, name, "model", false, false, null, 0));
		var id = store.start(s, agent, new Start(UUID.randomUUID(), "review architecture", "auto-team", 1));
		var children = store.scoped(s, () -> store.teams.members(id));
		assertThat(children).hasSize(3);
		var route = models.routes().getFirst();
		when(models.text(eq("model"), anyString()))
			.thenReturn(Mono.just(new ModelGateway.Result(route, "Checked", null, "stop")));
		for (var child : children) {
			assertThat(tick(id)).isEqualTo("joining");
			assertThat(tick(child.childId())).isEqualTo("completed");
			store.dispatched(new Work(workspace, owner, child.childId()));
		}
		assertThat(tick(id)).isEqualTo("completed");
		verify(models).text(eq("model"), contains("validation plan"));
		verify(models, times(4)).text(eq("model"), anyString());
		store.dispatched(new Work(workspace, owner, id));
	}

	@Test
	void semanticJudgeRequiresVerbatimEvidenceAndMemoryRanksTopics() {
		var output = json.createObjectNode()
			.put("verdict", "partial")
			.put("reason", "No date")
			.put("improvement", "Give a date")
			.put("evidence", "Friday");
		assertThatThrownBy(() -> AgentEngine.assessment(output, "Monday only"))
			.isInstanceOf(IllegalArgumentException.class);
		assertThat(AgentEngine.assessment(output, "Meet Friday").verdict()).isEqualTo("partial");
		var note = new AgentMemory.Note(UUID.randomUUID(), "Report currency", "USD", UUID.randomUUID(), "test", 1);
		assertThat(AgentMemory.score(AgentMemory.terms("What is our report currency please?"), note))
			.isGreaterThan(AgentMemory.score(AgentMemory.terms("USD"), note));
		assertThat(AgentMemory.score(AgentMemory.terms("is it current"), note)).isZero();
	}

	UUID start(String mode) {
		return store.start(s, agent, new Start(UUID.randomUUID(), "Buy apples", mode));
	}

	String tick(UUID id) {
		return engine.advance(workspace.toString(), owner.toString(), id.toString(), false);
	}

	Run run(UUID id) {
		return store.scoped(s, () -> store.lock(id));
	}

	void approve(UUID id) {
		store.decision(s, id, "approve", run(id).digest());
	}

	@Test
	void pendingDecisionSurvivesFiftyNewerRunsAndStaysPrivate() {
		var waiting = start("create");
		tick(waiting);
		admin.update("""
				INSERT INTO zincc.agent_run(id,workspace_id,actor_id,agent_id,version,goal,mode,state)
				SELECT gen_random_uuid(),?,?,?,1,'Later task','list','completed' FROM generate_series(1,51)
				""", workspace, owner, agent);
		assertThat(store.view(s).runs()).extracting(Run::id).contains(waiting);
		assertThat(store.view(new Scope(workspace, other)).runs()).extracting(Run::id).doesNotContain(waiting);
		store.decision(s, waiting, "cancel", null);
		assertThat(store.view(s).runs()).extracting(Run::id).doesNotContain(waiting);
	}

	@Test
	void engineChoiceFreezesBeforeDispatchAndRevocationStopsTheRun() {
		var engines = store.engines;
		var label = "local-" + agent;
		engines.connect(s, label);
		var account = engines.picker(s, agent)
			.accounts()
			.stream()
			.filter(a -> a.label().equals(label))
			.findFirst()
			.orElseThrow();
		var thread = UUID.randomUUID();
		admin.update("INSERT INTO zincc.conversation(id,workspace_id,owner_id,title) VALUES(?,?,?,'Fixture')", thread,
				workspace, owner);
		engines.choose(s, agent, new ConnectedEngines.Choice(account.id(), "fixture/word-count", null));
		engines.choose(s, agent, new ConnectedEngines.Choice(account.id(), "fixture/checklist", thread));
		var cmd = new ConnectedEngines.StartEngine(UUID.randomUUID(), "- [ ] sample", thread);
		var id = engines.start(s, agent, cmd);
		engines.choose(s, agent, new ConnectedEngines.Choice(null, null, thread));
		assertThat(engines.start(s, agent, cmd)).isEqualTo(id);
		var stale = new ConnectedEngines.StartEngine(UUID.randomUUID(), "changed in another tab", thread,
				new ConnectedEngines.Expected(account.id(), "fixture/checklist", account.generation()));
		assertThatThrownBy(() -> engines.start(s, agent, stale)).hasMessageContaining("409");
		assertThat(tick(id)).isEqualTo("running");
		assertThat(tick(id)).isEqualTo("completed");
		assertThat(run(id).outcome()).isEqualTo("Unchecked items: 1");
		var retry = engines.start(s, agent,
				new ConnectedEngines.StartEngine(UUID.randomUUID(), "three sample words", thread));
		assertThat(tick(retry)).isEqualTo("running");
		engines.revoke(s, account.id());
		engines.connect(s, label);
		assertThat(tick(retry)).isEqualTo("failed");
		assertThat(engines.picker(s, agent).receipts()).filteredOn(r -> r.run().equals(id))
			.singleElement()
			.satisfies(r -> assertThat(r.acknowledged()).isEqualTo("fixture/checklist"));
		assertThatThrownBy(() -> engines.picker(new Scope(workspace, other), agent)).hasMessageContaining("404");
	}

	@Test
	void ownerCanRestoreHistoryWithoutRewritingAPinnedRun() {
		var run = start("model");
		store.save(s, agent, new Definition("Changed", "New instructions", "model", false, false, null, 1));
		assertThat(store.history(new Scope(workspace, other), agent, 3)).isEmpty();
		var old = store.history(s, agent, 2).getFirst();
		assertThat(old.framework()).isEqualTo("native");
		store.save(s, agent, new Definition(old.name(), old.instructions(), old.route(), old.canRead(), old.canWrite(),
				old.delegateId(), 2, old.framework()));
		assertThat(store.history(s, agent, 4)).extracting(Agent::version).containsExactly(3, 2, 1);
		assertThat(run(run).version()).isEqualTo(1);
		assertThatThrownBy(() -> store.save(s, agent, definition(2, false, null))).hasMessageContaining("409");
	}

	@Test
	void olderClientsPreserveFrameworkWhenEditingDefinitions() {
		store.frameworkImage = "sha256:" + "0".repeat(64);
		store.save(s, agent, new Definition("Custom", "Check text", "model", false, false, null, 1, "langgraph"));
		store.save(s, agent, definition(2, false, null));
		assertThat(store.history(s, agent, 4).getFirst().framework()).isEqualTo("langgraph");
	}

	@org.junit.jupiter.params.ParameterizedTest
	@org.junit.jupiter.params.provider.ValueSource(strings = { "adk", "langgraph", "pydantic-ai" })
	@org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named = "ZINCC_FRAMEWORK_TEST_IMAGE",
			matches = "sha256:[a-f0-9]{64}")
	void isolatedFrameworkProposalWaitsForApprovalAndSurvivesWorkerReplacement(String framework) {
		store.frameworkImage = System.getenv("ZINCC_FRAMEWORK_TEST_IMAGE");
		store.save(s, agent,
				new Definition("Framework test", "Plan one step", "model", true, true, null, 1, framework));
		var response = new ModelGateway.Result(models.routes().getFirst(),
				"```JSON\r\n{\"action\":\"create\",\"value\":\"Buy apples\"}\r\n```", null, "stop");
		when(models.text(eq("model"), anyString())).thenReturn(Mono.just(response));
		var id = start("model");
		assertThat(tick(id)).isEqualTo("waiting");
		engine = new AgentEngine(store, tasks, models, json);
		assertThat(tick(id)).isEqualTo("waiting");
		store.decision(s, id, "cancel", null);
		assertThat(tick(id)).isEqualTo("cancelled");
		verify(models, times(1)).text(eq("model"), anyString());
	}

	@Test
	void inboxSeparatesPersonalRunsEvenForSharedAgentsAndKeepsOlderReviewsReachable() {
		store.save(s, agent, definition(1, true, other));
		var pending = start("create");
		store.scoped(s, () -> store.set(pending, "waiting", ""));
		admin.update("""
				INSERT INTO zincc.agent_run(id,workspace_id,actor_id,agent_id,version,goal,mode,state,created_at)
				SELECT gen_random_uuid(),?,?,?,2,'Private goal ' || i,'model','completed',now()+i*interval '1 second'
				FROM generate_series(1,21) i
				""", workspace, owner, agent);
		var inbox = store.inbox(s, agent);
		assertThat(inbox.runs()).hasSize(20).extracting(Run::id).doesNotContain(pending);
		assertThat(inbox.agents()).filteredOn(a -> a.id().equals(agent))
			.singleElement()
			.satisfies(a -> assertThat(a.reviewId()).isEqualTo(pending));
		var delegate = new Scope(workspace, other);
		var shared = store.inbox(delegate, agent);
		assertThat(shared.runs()).isEmpty();
		assertThat(shared.agents()).filteredOn(a -> a.id().equals(agent)).singleElement().satisfies(a -> {
			assertThat(a.reviewId()).isNull();
			assertThat(a.preview()).isNull();
		});
		store.save(s, agent, definition(2, true, null));
		assertThatThrownBy(() -> store.inbox(delegate, agent)).hasMessageContaining("404");
	}

	@Test
	void homeProjectsVisibleAgentsAndOnlyTheCallersOutstandingWork() throws Exception {
		var desk = UUID.randomUUID();
		var org = UUID.randomUUID();
		admin.update("INSERT INTO zincc.organization VALUES(?)", org);
		admin.update("INSERT INTO zincc.workspace VALUES(?,?,'Desk')", desk, org);
		admin.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner'),(?,?,'member')", desk, owner, desk,
				other);
		var actor = new Scope(desk, owner);
		var bot = UUID.randomUUID();
		when(tasks.configured(actor)).thenReturn(true);
		store.save(actor, bot, definition(0, true, null));
		store.connect(actor, true);
		var id = store.start(actor, bot, new Start(UUID.randomUUID(), "Review order", "create"));
		assertThat(store.home(actor).reviews()).isEmpty();
		assertThat(store.home(actor).activeRuns()).extracting(ReviewLink::id).containsExactly(id);
		assertThat(store.home(new Scope(desk, other)).activeRuns()).isEmpty();
		assertThat(engine.advance(desk.toString(), owner.toString(), id.toString(), false)).isEqualTo("waiting");
		assertThat(store.home(actor).activeRuns()).isEmpty();
		assertThat(store.home(actor).reviews()).extracting(ReviewLink::id).containsExactly(id);
		assertThat(store.home(actor).agents()).extracting(AgentLink::id).containsExactly(bot);
		var colleague = new Scope(desk, other);
		assertThat(store.home(colleague).agents()).isEmpty();
		assertThat(store.home(colleague).reviews()).isEmpty();
		store.decision(actor, id, "cancel", null);
		assertThat(store.home(actor).reviews()).isEmpty();
	}

	@Test
	void versionsAndOutboxRemainScopedAndDuplicateStartsDoNotRerun() {
		UUID id = start("create");
		assertThat(store.start(s, agent, new Start(id, "Buy apples", "create"))).isEqualTo(id);
		assertThatThrownBy(() -> store.start(s, agent, new Start(id, "Changed", "create"))).hasMessageContaining("409");
		store.save(s, agent, definition(1, true, other));
		assertThat(store.start(s, agent, new Start(id, "Buy apples", "create", 1))).isEqualTo(id);
		assertThatThrownBy(() -> store.start(s, agent, new Start(id, "Buy apples", "create", 2)))
			.hasMessageContaining("409");
		var stale = new Start(UUID.randomUUID(), "Stale review", "list", 1);
		assertThatThrownBy(() -> store.start(s, agent, stale)).hasMessageContaining("409");
		assertThat(store.view(s).runs()).extracting(Run::id).doesNotContain(stale.requestId());
		assertThat(store.pending()).noneMatch(w -> w.run().equals(stale.requestId()));
		assertThat(run(id).version()).isOne();
		assertThat(store.pending()).anyMatch(w -> w.run().equals(id));
		var delegated = new Scope(workspace, other);
		assertThat(store.view(delegated).agents()).extracting(Agent::id).contains(agent);
		assertThat(store.view(delegated).runs()).extracting(Run::id).doesNotContain(id);
		assertThatThrownBy(() -> store.save(delegated, agent, definition(2, true, null))).hasMessageContaining("409");
		var delegatedRun = store.start(delegated, agent, new Start(UUID.randomUUID(), "Private", "list"));
		store.save(s, agent, definition(2, true, null));
		assertThat(engine.advance(workspace.toString(), other.toString(), delegatedRun.toString(), false))
			.isEqualTo("failed");
	}

	@Test
	void changedApprovalAndRevokedOrReconnectedGrantsCannotDispatch() throws Exception {
		UUID id = start("create");
		assertThat(tick(id)).isEqualTo("waiting");
		assertThatThrownBy(() -> store.decision(s, id, "approve", "altered")).hasMessageContaining("409");
		approve(id);
		store.connect(s, false);
		store.connect(s, true);
		assertThat(tick(id)).isEqualTo("failed");
		verify(tasks, never()).create(any(), any(), any());
		var next = start("create");
		assertThat(tick(next)).isEqualTo("waiting");
		approve(next);
		store.save(s, agent, definition(1, false, null));
		assertThat(tick(next)).isEqualTo("failed");
		verify(tasks, never()).create(any(), any(), any());
	}

	@Test
	void lostAcknowledgementReconcilesWithoutAnotherWrite() throws Exception {
		var id = start("create");
		tick(id);
		approve(id);
		when(tasks.create(any(), eq(id), anyString())).thenThrow(new IOException("lost receipt"));
		when(tasks.reconcile(any(), eq(id), anyString())).thenReturn("", "task-17");
		assertThat(tick(id)).isEqualTo("unknown");
		assertThat(tick(id)).isEqualTo("unknown");
		assertThat(engine.reconcile(s, id)).isEqualTo("completed");
		assertThat(run(id).receipt()).isEqualTo("task-17");
		verify(tasks, times(1)).create(any(), eq(id), anyString());
	}

	@Test
	void recoveredClaimOnlyChecksReceiptAndCancelledRunNeverWrites() throws Exception {
		var id = start("create");
		tick(id);
		approve(id);
		store.scoped(s, () -> store.set(id, "dispatching", "Crash after claiming"));
		when(tasks.reconcile(any(), eq(id), anyString())).thenReturn("receipt");
		assertThat(tick(id)).isEqualTo("completed");
		var cancelled = start("create");
		tick(cancelled);
		store.decision(s, cancelled, "cancel", null);
		assertThat(tick(cancelled)).isEqualTo("cancelled");
		verify(tasks, never()).create(any(), any(), any());
	}

	@Test
	void identicalReadStopsLoopAndInvalidModelStepFails() throws Exception {
		var id = start("model");
		var response = new ModelGateway.Result(models.routes().getFirst(), "{\"action\":\"list\",\"value\":\"\"}", null,
				"stop");
		when(models.text(eq("model"), anyString())).thenReturn(Mono.just(response));
		when(tasks.list(any())).thenReturn(json.readTree("{\"items\":[{\"title\":\"one\"}]}"));
		assertThat(tick(id)).isEqualTo("running");
		assertThat(tick(id)).isEqualTo("failed");
		assertThat(run(id).outcome()).contains("no progress");
		var bad = start("model");
		when(models.text(eq("model"), anyString())).thenReturn(Mono.error(new IllegalStateException()));
		assertThat(tick(bad)).isEqualTo("failed");
		var over = start("model");
		admin.update("UPDATE zincc.agent_run SET steps=6 WHERE id=?", over);
		assertThat(tick(over)).isEqualTo("failed");
		assertThat(run(over).outcome()).contains("budget");
	}

	@Test
	void parallelReviewersHaveLineageAndReturnOnlyOneApprovedResult() throws Exception {
		var first = UUID.randomUUID();
		var second = UUID.randomUUID();
		store.save(s, first, new Definition("Copy", "Check wording", "model", true, true, null, 0));
		store.save(s, second, new Definition("Amounts", "Check totals", "model", true, true, null, 0));
		var request = new AgentTeams.Request(UUID.randomUUID(), "Review the proposal", List.of(first, second));
		UUID parent = store.teams.start(s, agent, request);
		assertThat(store.teams.start(s, agent, request)).isEqualTo(parent);
		assertThatThrownBy(() -> store.teams.start(s, agent,
				new AgentTeams.Request(parent, request.goal(), List.of(second, first))))
			.hasMessageContaining("409");
		assertThatThrownBy(() -> store.teams.start(s, agent,
				new AgentTeams.Request(UUID.randomUUID(), "goal", List.of(first, first))))
			.hasMessageContaining("400");
		var kids = store.scoped(s, () -> store.teams.members(parent));
		assertThat(kids).extracting(AgentTeams.Member::agentId).containsExactly(first, second);
		assertThat(tick(parent)).isEqualTo("joining");
		var barrier = new java.util.concurrent.CyclicBarrier(2);
		when(models.text(eq("model"), anyString())).thenAnswer(invocation -> {
			barrier.await(5, java.util.concurrent.TimeUnit.SECONDS);
			String prompt = invocation.getArgument(1);
			return Mono.just(new ModelGateway.Result(models.routes().getFirst(),
					prompt.contains("Check totals") ? "Amount mismatch" : "Wording mismatch", null, "stop"));
		});
		try (var tasks = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
			var a = tasks.submit(() -> tick(kids.getFirst().childId()));
			var b = tasks.submit(() -> tick(kids.getLast().childId()));
			assertThat(a.get()).isEqualTo("completed");
			assertThat(b.get()).isEqualTo("completed");
		}
		assertThat(tick(parent)).isEqualTo("waiting");
		assertThatThrownBy(() -> store.decision(s, parent, "select", UUID.randomUUID().toString()))
			.hasMessageContaining("409");
		store.decision(s, parent, "select", kids.getLast().childId().toString());
		assertThat(run(parent).outcome()).isEqualTo("Amount mismatch");
		var combined = store.teams.start(s, agent,
				new AgentTeams.Request(UUID.randomUUID(), "Review the proposal again", List.of(first, second)));
		var children = store.scoped(s, () -> store.teams.members(combined));
		try (var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
			var a = pool.submit(() -> tick(children.getFirst().childId()));
			var b = pool.submit(() -> tick(children.getLast().childId()));
			assertThat(a.get()).isEqualTo("completed");
			assertThat(b.get()).isEqualTo("completed");
		}
		assertThat(tick(combined)).isEqualTo("waiting");
		store.decision(s, combined, "select", "all");
		assertThat(run(combined).outcome()).isEqualTo("Reviewer 1 · Wording mismatch\n\nReviewer 2 · Amount mismatch");
		verify(tasks, never()).list(any());
		verify(tasks, never()).create(any(), any(), any());
	}

	@Test
	void parentCancellationFencesAnAlreadyRunningModelResponse() throws Exception {
		UUID reviewer = UUID.randomUUID();
		store.save(s, reviewer, definition(0, true, null));
		var parent = store.teams.start(s, agent, new AgentTeams.Request(UUID.randomUUID(), "goal", List.of(reviewer)));
		var child = store.scoped(s, () -> store.teams.members(parent)).getFirst().childId();
		var started = new java.util.concurrent.CountDownLatch(1);
		var release = new java.util.concurrent.CountDownLatch(1);
		when(models.text(eq("model"), anyString())).thenAnswer(i -> {
			started.countDown();
			release.await(6, java.util.concurrent.TimeUnit.SECONDS);
			return Mono.just(new ModelGateway.Result(models.routes().getFirst(), "late result", null, "stop"));
		});
		try (var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
			var working = pool.submit(() -> tick(child));
			try {
				assertThat(started.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
				store.decision(s, parent, "cancel", null);
			}
			finally {
				release.countDown();
			}
			assertThat(working.get()).isEqualTo("cancelled");
		}
		assertThat(run(child).outcome()).doesNotContain("late result");
		assertThat(tick(parent)).isEqualTo("cancelled");
	}

	@Test
	void privateRecallCoalescesReadersAndRechecksRevisionsMembershipAndSourceDeletion() throws Exception {
		var source = start("list");
		store.scoped(s, () -> store.set(source, "completed", "Source fixture"));
		var mem = store.memory;
		var id = UUID.randomUUID();
		mem.edit(s, new AgentMemory.Edit(id, "Report currency", "USD", source, 0));
		long before = mem.loads.sum();
		try (var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
			var futures = java.util.stream.IntStream.range(0, 16)
				.mapToObj(i -> pool.submit(() -> mem.recall(s, "currency")))
				.toList();
			for (var future : futures)
				assertThat(future.get()).extracting(AgentMemory.Note::fact).containsExactly("USD");
		}
		assertThat(mem.loads.sum() - before).isOne();
		var worker = mock(io.zincc.knowledge.KnowledgeWorker.class);
		var local = java.util.Optional.of(worker);
		when(worker.embedNotes(anyList())).thenReturn(new double[][] { { 1, 0 }, { 1, 0 } });
		assertThat(mem.related(s, "billing unit", local).notes()).extracting(AgentMemory.Note::fact)
			.containsExactly("USD");
		assertThat(mem.related(s, "currency", java.util.Optional.empty()).method()).isEqualTo("keyword");
		var foreign = new Scope(workspace, other);
		assertThat(mem.related(foreign, "billing unit", local).notes()).isEmpty();
		verify(worker, times(1)).embedNotes(anyList());
		assertThat(mem.recall(foreign, "currency")).isEmpty();
		assertThatThrownBy(() -> mem.edit(foreign, new AgentMemory.Edit(UUID.randomUUID(), "x", "y", source, 0)))
			.hasMessageContaining("404");
		assertThatThrownBy(
				() -> mem.edit(s, new AgentMemory.Edit(UUID.randomUUID(), "REPORT CURRENCY", "EUR", source, 0)))
			.hasMessageContaining("409");
		mem.edit(s, new AgentMemory.Edit(id, "Report currency", "EUR", source, 1));
		assertThatThrownBy(() -> mem.edit(s, new AgentMemory.Edit(id, "Report currency", "JPY", source, 1)))
			.hasMessageContaining("409");
		assertThat(mem.recall(s, "USD")).isEmpty();
		assertThat(mem.recall(s, "EUR")).extracting(AgentMemory.Note::sourceId).containsExactly(source);
		admin.update("DELETE FROM zincc.workspace_membership WHERE workspace_id=? AND principal_id=?", workspace,
				owner);
		try {
			assertThatThrownBy(() -> mem.recall(s, "EUR")).hasMessageContaining("404");
		}
		finally {
			admin.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner')", workspace, owner);
		}
		var recall = store.start(s, agent, new Start(UUID.randomUUID(), "EUR", "recall"));
		assertThat(tick(recall)).isEqualTo("completed");
		assertThat(run(recall).outcome()).contains("1").doesNotContain("EUR");
		mem.remove(s, id, 2);
		assertThat(mem.recall(s, "EUR")).isEmpty();
		mem.edit(s, new AgentMemory.Edit(UUID.randomUUID(), "Report currency", "GBP", source, 0));
		assertThat(mem.recall(s, "GBP")).hasSize(1);
		admin.update("DELETE FROM zincc.agent_outbox WHERE run_id=?", source);
		admin.update("DELETE FROM zincc.agent_run WHERE id=?", source);
		assertThat(mem.recall(s, "GBP")).isEmpty();
	}

	@Test
	void userSelectedLocalReviewNeedsNoModelOrConnectorAndCannotChangeOnReplay() {
		UUID reviewer = UUID.randomUUID();
		store.save(s, reviewer, definition(0, false, null));
		var key = UUID.randomUUID();
		var goal = "- [ ] A\n- [x] B";
		var req = new AgentTeams.Request(key, goal, List.of(reviewer), java.util.Map.of(reviewer, "checklist"));
		store.teams.start(s, agent, req);
		assertThatThrownBy(() -> store.teams.start(s, agent, new AgentTeams.Request(key, goal, List.of(reviewer))))
			.hasMessageContaining("409");
		var child = store.scoped(s, () -> store.teams.members(key)).getFirst();
		assertThat(tick(child.childId())).isEqualTo("completed");
		assertThat(tick(key)).isEqualTo("completed");
		assertThat(run(key).outcome()).isEqualTo("Unchecked checklist items: 1");
		verify(models, never()).text(any(), any());
	}

}
