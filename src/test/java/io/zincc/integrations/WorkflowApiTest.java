package io.zincc.integrations;

import io.zincc.identity.SessionPrincipal;
import io.zincc.knowledge.KnowledgeReports;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.*;
import java.util.concurrent.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class WorkflowApiTest {

	EmbeddedPostgres pg;

	JdbcTemplate admin;

	UUID workspace = UUID.randomUUID(), owner = UUID.randomUUID(), other = UUID.randomUUID();

	SessionPrincipal principals = mock(SessionPrincipal.class);

	WorkflowApi api;

	WorkflowBookings bookings;

	WorkflowProviders providers;

	WorkflowPacks packs;

	@BeforeAll
	void start() throws Exception {
		pg = EmbeddedPostgres.builder().setServerConfig("listen_addresses", "127.0.0.1").start();
		admin = new JdbcTemplate(pg.getPostgresDatabase());
		admin.execute("CREATE ROLE zincc_reader NOLOGIN");
		admin.execute("CREATE ROLE pack_test LOGIN IN ROLE zincc_reader");
		Flyway.configure().dataSource(pg.getPostgresDatabase()).defaultSchema("zincc").load().migrate();
		var org = UUID.randomUUID();
		admin.update("INSERT INTO zincc.organization VALUES(?)", org);
		admin.update("INSERT INTO zincc.workspace VALUES(?,?,'packs')", workspace, org);
		admin.update("INSERT INTO zincc.principal VALUES(?),(?)", owner, other);
		admin.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner'),(?,?,'member')", workspace, owner,
				workspace, other);
		var json = new JsonMapper();
		var env = new MockEnvironment().withProperty("ZINCC_PACK_OWNER", owner.toString())
			.withProperty("ZINCC_PACK_WORKSPACE", workspace.toString())
			.withProperty("ZINCC_PACK_CALDAV_COLLECTION", "http://127.0.0.1:5232/qa/calendar/")
			.withProperty("ZINCC_PACK_CALDAV_USER", "qa")
			.withProperty("ZINCC_PACK_CALDAV_PASSWORD", "synthetic");
		providers = spy(new WorkflowProviders(env, json));
		packs = new WorkflowPacks(json);
		var store = new IntegrationStore(pg.getDatabase("pack_test", "postgres"), new ProviderClient(env, json), env,
				json);
		api = new WorkflowApi(store, principals, packs, json, mock(ObjectProvider.class), providers);
		bookings = new WorkflowBookings(store, principals);
	}

	@Test
	void workspaceOfferHasOneSlotAndReleasesItOnlyOnce() throws Exception {
		var member = mock(org.springframework.security.oauth2.core.oidc.user.OidcUser.class);
		when(principals.resolve(member)).thenReturn(Optional.of(other));
		var cmd = new WorkflowBookings.NewOffer(UUID.randomUUID(), "QA desk", "USD", "12.00",
				java.time.Instant.now().plusSeconds(3600), 1);
		assertThatThrownBy(() -> bookings.publish(member, workspace, cmd)).hasMessageContaining("404");
		var offer = bookings.publish(null, workspace, cmd);
		var f = fields(WorkflowBookings.reference(offer.id()), "itinerary", offer.itinerary(), "currency", "USD",
				"quote", "12.00", "budget", "13.00", "terms", offer.terms());
		var a = api.prepare(null, workspace, new WorkflowApi.Draft(UUID.randomUUID(), "booking", f));
		var b = api.prepare(member, workspace, new WorkflowApi.Draft(UUID.randomUUID(), "booking", f));
		var record = new WorkflowApi.Change("record", "");
		api.change(null, workspace, a.id(), record);
		api.change(member, workspace, b.id(), record);
		var reserve = new WorkflowApi.Change("reserve", "");
		var cancel = new WorkflowApi.Change("cancel-reservation", "");
		try (var workers = Executors.newVirtualThreadPerTaskExecutor()) {
			var gate = new CountDownLatch(1);
			var one = workers.submit(() -> {
				gate.await();
				return api.change(null, workspace, a.id(), reserve);
			});
			var two = workers.submit(() -> {
				gate.await();
				return api.change(member, workspace, b.id(), reserve);
			});
			gate.countDown();
			int successes = 0;
			for (var job : List.of(one, two)) {
				try {
					assertThat(job.get(10, TimeUnit.SECONDS).state()).isEqualTo("reserved");
					successes++;
				}
				catch (ExecutionException ex) {
					assertThat(ex.getCause()).hasMessageContaining("No slots remain");
				}
			}
			assertThat(successes).isOne();
			assertThat(bookings.offers(member, workspace).getFirst().available()).isZero();
			boolean first = api.view(null, workspace)
				.cases()
				.stream()
				.anyMatch(c -> c.id().equals(a.id()) && c.state().equals("reserved"));
			var actor = first ? null : member;
			var id = first ? a.id() : b.id();
			api.change(actor, workspace, id, cancel);
			api.change(actor, workspace, id, cancel);
			assertThat(bookings.offers(member, workspace).getFirst().available()).isOne();
		}
	}

	@BeforeEach
	void login() {
		when(principals.resolve(null)).thenReturn(Optional.of(owner));
	}

	@AfterAll
	void stop() throws Exception {
		if (pg != null)
			pg.close();
	}

	Map<String, String> fields(String ref, String... more) {
		var f = new HashMap<String, String>();
		f.put("reference", ref);
		f.put("source", "https://example.org/evidence");
		for (int i = 0; i < more.length; i += 2)
			f.put(more[i], more[i + 1]);
		return f;
	}

	@Test
	void simultaneousReceiptsAreRecordedOnceAndCannotCrossOwners() throws Exception {
		var f = fields("merchant/12", "net", "100.01", "tax", "0.09", "statement", "100.10", "currency", "usd");
		try (var workers = Executors.newVirtualThreadPerTaskExecutor()) {
			var gate = new CountDownLatch(1);
			var jobs = new ArrayList<Future<WorkflowApi.Case>>();
			for (int i = 0; i < 5; i++)
				jobs.add(workers.submit(() -> {
					gate.await();
					return api.prepare(null, workspace, new WorkflowApi.Draft(UUID.randomUUID(), "expenses", f));
				}));
			gate.countDown();
			Set<UUID> ids = new HashSet<>();
			for (var job : jobs)
				ids.add(job.get(10, TimeUnit.SECONDS).id());
			assertThat(ids).hasSize(1);
			UUID id = ids.iterator().next();
			assertThatThrownBy(() -> api.export(null, workspace, id)).hasMessageContaining("409");
			var record = api.change(null, workspace, id, new WorkflowApi.Change("record", ""));
			assertThat(record.summary()).contains("100.10 USD");
			assertThat(new String(api.export(null, workspace, id).getBody())).contains("100.10");
			f.put("statement", "100.11");
			assertThatThrownBy(
					() -> api.prepare(null, workspace, new WorkflowApi.Draft(UUID.randomUUID(), "expenses", f)))
				.hasMessageContaining("400");
			f.put("net", "100.02");
			assertThatThrownBy(
					() -> api.prepare(null, workspace, new WorkflowApi.Draft(UUID.randomUUID(), "expenses", f)))
				.hasMessageContaining("409");
			var proof = new WorkflowApi.Change("attest", "https://example.org/confirmation/12");
			assertThat(api.change(null, workspace, id, proof).state()).isEqualTo("attested");
			assertThat(api.change(null, workspace, id, proof).receipt()).isEqualTo(proof.receipt());
			when(principals.resolve(null)).thenReturn(Optional.of(other));
			assertThat(api.view(null, workspace).cases()).isEmpty();
			assertThat(api.view(null, workspace).providers()).isEmpty();
			assertThatThrownBy(() -> api.change(null, workspace, id, proof)).hasMessageContaining("404");
			assertThatThrownBy(() -> api.export(null, workspace, id)).hasMessageContaining("404");
		}
	}

	@Test
	void lostCalendarReplyOnlyPermitsReadback() {
		var f = fields("house/boiler", "task", "Service boiler", "date", "2027-04-13", "contact", "QA");
		var c = api.prepare(null, workspace, new WorkflowApi.Draft(UUID.randomUUID(), "home", f));
		api.change(null, workspace, c.id(), new WorkflowApi.Change("record", ""));
		var t = api.view(null, workspace).providers().get("home");
		var url = java.net.URI.create(t.destination()).resolve(c.id() + ".ics");
		String event = new String(api.export(null, workspace, c.id()).getBody(),
				java.nio.charset.StandardCharsets.UTF_8);
		doThrow(IntegrationStore.conflict("Lost reply")).when(providers)
			.request(eq("PUT"), eq(url), anyMap(), anyString());
		var approve = new WorkflowApi.Delivery(t, false);
		assertThatThrownBy(() -> api.deliver(null, workspace, c.id(), approve)).hasMessageContaining("409");
		assertThatThrownBy(() -> api.deliver(null, workspace, c.id(), approve)).hasMessageContaining("409");
		doReturn(new WorkflowProviders.Reply(200, event.replace("Service boiler", "Other event")),
				new WorkflowProviders.Reply(200, event))
			.when(providers)
			.request(eq("GET"), eq(url), anyMap(), isNull());
		var check = new WorkflowApi.Delivery(t, true);
		assertThatThrownBy(() -> api.deliver(null, workspace, c.id(), check)).hasMessageContaining("409");
		assertThat(api.deliver(null, workspace, c.id(), check).state()).isEqualTo("verified");
		verify(providers, times(1)).request(eq("PUT"), eq(url), anyMap(), anyString());
	}

	@Test
	void rejectsUnmatchedCriteriaOverBudgetAndExecutableUrls() {
		var sales = fields("lead", "criteria", "Size\nMarket", "matched", "Unlisted", "message", "Hello");
		assertThatThrownBy(() -> packs.prepare(packs.pack("sales"), sales)).hasMessageContaining("criterion");
		var trip = fields("offer", "currency", "USD", "quote", "20.01", "budget", "20", "itinerary", "R1", "terms",
				"Refundable");
		assertThatThrownBy(() -> packs.prepare(packs.pack("booking"), trip)).hasMessageContaining("maximum");
		trip.put("source", "javascript:alert(1)");
		assertThatThrownBy(() -> packs.prepare(packs.pack("booking"), trip)).hasMessageContaining("HTTPS");
	}

	@Test
	void paperScenarioUsesSideAndExactLimit() {
		var order = fields("sim-1", "symbol", "XYZ", "side", "Sell", "quantity", "3", "limit", "12.50", "observed",
				"12.45");
		assertThat(packs.prepare(packs.pack("paper"), order).summary()).contains("open");
		order.put("side", "Buy");
		assertThat(packs.prepare(packs.pack("paper"), order).summary()).contains("37.35");
	}

	@Test
	@org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named = "ZINCC_TEST_CALDAV_URL",
			matches = "http://127[.]0[.]0[.]1:.*")
	void realCalendarAcceptsAndReturnsTheExactEvent() {
		var env = new MockEnvironment().withProperty("ZINCC_PACK_WORKSPACE", workspace.toString())
			.withProperty("ZINCC_PACK_OWNER", owner.toString())
			.withProperty("zincc.local-only", "true")
			.withProperty("ZINCC_PACK_CALDAV_COLLECTION", System.getenv("ZINCC_TEST_CALDAV_URL"))
			.withProperty("ZINCC_PACK_CALDAV_USER", "fixture")
			.withProperty("ZINCC_PACK_CALDAV_PASSWORD", System.getenv("ZINCC_TEST_CALDAV_PASSWORD"));
		var provider = new WorkflowProviders(env, new JsonMapper());
		var scope = new IntegrationStore.Scope(workspace, owner);
		var f = fields("qa/calendar", "date", "2027-07-02", "task", "Synthetic service", "contact", "Test household");
		var c = api.prepare(null, workspace, new WorkflowApi.Draft(UUID.randomUUID(), "home", f));
		var target = provider.targets(scope).get("home");
		assertThat(provider.perform(scope, c, target, true)).endsWith(c.id() + ".ics");
		assertThat(provider.perform(scope, c, target, false)).endsWith(c.id() + ".ics");
	}

}
