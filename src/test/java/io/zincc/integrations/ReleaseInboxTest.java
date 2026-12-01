package io.zincc.integrations;

import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.assertThat;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ReleaseInboxTest {

	private EmbeddedPostgres pg;

	private JdbcTemplate operator;

	private IntegrationStore store;

	private final UUID workspace = UUID.randomUUID();

	private final IntegrationStore.Scope owner = new IntegrationStore.Scope(workspace, UUID.randomUUID());

	private final IntegrationStore.Scope colleague = new IntegrationStore.Scope(workspace, UUID.randomUUID());

	@BeforeAll
	void start() throws Exception {
		pg = EmbeddedPostgres.builder().setServerConfig("listen_addresses", "127.0.0.1").start();
		operator = new JdbcTemplate(pg.getPostgresDatabase());
		operator.execute("CREATE ROLE zincc_reader NOLOGIN");
		operator.execute("CREATE ROLE inbox_runtime LOGIN IN ROLE zincc_reader");
		Flyway.configure().dataSource(pg.getPostgresDatabase()).defaultSchema("zincc").load().migrate();
		var org = UUID.randomUUID();
		operator.update("INSERT INTO zincc.organization VALUES(?)", org);
		operator.update("INSERT INTO zincc.workspace VALUES(?,?,'Release')", workspace, org);
		operator.update("INSERT INTO zincc.principal VALUES(?),(?)", owner.owner(), colleague.owner());
		operator.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner'),(?,?,'member')", workspace,
				owner.owner(), workspace, colleague.owner());
		var env = new MockEnvironment();
		var json = new JsonMapper();
		store = new IntegrationStore(pg.getDatabase("inbox_runtime", "postgres"), new ProviderClient(env, json), env,
				json);
	}

	@TestFactory
	Stream<DynamicTest> qualifiedSummaries() {
		return Stream.of("gmail", "slack", "calendar")
			.flatMap(provider -> Stream.of("ready", "syncing", "revoked", "rate_limited")
				.flatMap(state -> Stream.of(true, false)
					.flatMap(fresh -> Stream.of(owner, colleague)
						.map(actor -> DynamicTest.dynamicTest(
								provider + "-" + state + "-" + fresh + "-" + (actor == owner ? "owner" : "colleague"),
								() -> {
									var feed = UUID.randomUUID();
									operator.update(
											"""
													INSERT INTO zincc.feed(id,workspace_id,owner_id,provider,label,resource,fixture,secret,grant_scope,state,synced_at)
													VALUES(?,?,?,?,'Fixture','demo',true,'','',?,now()-make_interval(mins=>?))
													""",
											feed, workspace, owner.owner(), provider, state, fresh ? 1 : 11);
									operator.update(
											"""
													INSERT INTO zincc.feed_item SELECT ?,n::text,'item '||n,n::text,gen_random_uuid()
													FROM generate_series(1,4) n
													""",
											feed);
									var summaries = store.scoped(actor, () -> store.summaries(feed))
										.stream()
										.map(IntegrationStore.Summary::summary)
										.toList();
									assertThat(summaries).isEqualTo(state.equals("ready") && fresh && actor == owner
											? List.of("item 4", "item 3", "item 2") : List.of());
								})))));
	}

	@AfterAll
	void stop() throws Exception {
		if (pg != null)
			pg.close();
	}

}
