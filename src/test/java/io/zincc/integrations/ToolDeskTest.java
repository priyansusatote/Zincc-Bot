package io.zincc.integrations;

import io.zincc.model.ModelGateway;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static io.zincc.integrations.ToolCatalog.*;
import static io.zincc.integrations.ToolDesk.*;

class ToolDeskTest {

	final JsonMapper json = new JsonMapper();

	@Test
	void plannerCannotSpecifyAnExecutionOrInventSources() {
		var plan = json.readTree(
				"""
						{"steps":[{"task":"find grant papers","source":"scholar-search","dependent":false},{"task":"prepare a Slack draft","source":"apps","dependent":true}]}
						""");
		assertThat(steps(plan)).hasSize(2);
		for (var invalid : List.of(plan.toString().replace("false", "true"), plan.toString().replace("apps", "unknown"),
				"{\"steps\":[]}"))
			assertThatThrownBy(() -> steps(json.readTree(invalid))).hasMessageContaining("502");
	}

	@Test
	void validateSchemaAndProtocol() {
		var schema = json.readTree("{\"properties\":{\"name\":{\"type\":\"string\"}},\"required\":[\"name\"]}");
		validate(schema, json.readTree("{\"name\":\"ok\"}"));
		for (var input : List.of("{}", "{\"name\":4}", "{\"name\":\"ok\",\"session_id\":\"other\"}"))
			assertThatThrownBy(() -> validate(schema, json.readTree(input))).hasMessageContaining("400");
		assertThatThrownBy(() -> slug("COMPOSIO_MULTI_EXECUTE_TOOL")).hasMessageContaining("400");
		assertThatThrownBy(() -> app("../other")).hasMessageContaining("400");
		assertThatThrownBy(() -> ContextTools.result(json.readTree("{\"jsonrpc\":\"2.0\",\"id\":2,\"result\":{}}"), 1))
			.hasMessageContaining("502");
		assertThatThrownBy(() -> ContextTools
			.result(json.readTree("{\"jsonrpc\":\"2.0\",\"id\":3,\"result\":{\"isError\":true}}"), 3))
			.hasMessageContaining("502");
		var env = new MockEnvironment().withProperty("zincc.local-only", "true")
			.withProperty("CONTEXT_DEV_API_KEY", "key")
			.withProperty("COMPOSIO_API_KEY", "key");
		var transport = new ToolTransport(env, json);
		assertThatThrownBy(() -> new ContextTools(transport)).hasMessageContaining("409");
		assertThatThrownBy(() -> new ToolCatalog(transport).browse("", "", "")).hasMessageContaining("409");
	}

	@Test
	void searchShortlistAndLazySchema() {
		var transport = mock(ToolTransport.class);
		when(transport.enabled(false)).thenReturn(true);
		when(transport.session(eq("POST"), eq(""), any())).thenReturn(json.readTree("{\"session_id\":\"trs_demo\"}"));
		when(transport.session(eq("POST"), eq("/trs_demo/search"), any())).thenReturn(json.readTree(
				"""
						{"success":true,"results":[{"primary_tool_slugs":["NOTION_FIND"],"related_tool_slugs":["NOTION_FIND","COMPOSIO_PROXY","B","C","D","E","F","G"]}]}
						"""));
		var catalog = new ToolCatalog(transport);
		var result = catalog.search("find my notes");
		assertThat(result.items()).hasSize(6);
		assertThat(result.items().getFirst().slug()).isEqualTo("NOTION_FIND");
		verify(transport).session("DELETE", "/trs_demo", null);
		verify(transport, never()).composio(any(), any(), any());
		when(transport.composio("GET", "/api/v3.1/tools/NOTION_FIND", null)).thenReturn(json.readTree("""
				{"slug":"NOTION_FIND","toolkit":{"slug":"notion"},"input_parameters":{"type":"object"}}
				"""));
		catalog.spec("", "NOTION_FIND");
		catalog.spec("", "NOTION_FIND");
		verify(transport).composio("GET", "/api/v3.1/tools/NOTION_FIND", null);
	}

	@Test
	void publicReadUsesOneAppAndCleansSessionOnSuccessAndFailure() {
		var transport = mock(ToolTransport.class);
		when(transport.session(eq("POST"), eq(""), any())).thenReturn(json.readTree("{\"session_id\":\"trs_public\"}"));
		var args = json.createObjectNode();
		var item = new Item("hackernews", "HACKERNEWS_GET_TOP_STORIES", "", "", true);
		when(transport.session("POST", "/trs_public/execute", Map.of("tool_slug", item.slug(), "arguments", args)))
			.thenReturn(json.readTree("{\"result_type\":\"completed\",\"data\":{\"count\":10}}"),
					json.readTree("{\"result_type\":\"completed\",\"data\":{\"successful\":false}}"));
		var catalog = new ToolCatalog(transport);
		assertThat(catalog.execute(item, null, args).path("count").asInt()).isEqualTo(10);
		assertThatThrownBy(() -> catalog.execute(item, null, args)).hasMessageContaining("502");
		verify(transport, times(2)).session("DELETE", "/trs_public", null);
	}

	@Test
	void exactApprovalIsPrivateAndSingleUseEvenOnLostReply() throws Exception {
		try (var pg = EmbeddedPostgres.builder().setServerConfig("listen_addresses", "127.0.0.1").start()) {
			var db = new JdbcTemplate(pg.getPostgresDatabase());
			db.execute("CREATE ROLE zincc_reader NOLOGIN");
			db.execute("CREATE ROLE pilot LOGIN IN ROLE zincc_reader");
			Flyway.configure().dataSource(pg.getPostgresDatabase()).defaultSchema("zincc").load().migrate();
			UUID org = UUID.randomUUID(), w = UUID.randomUUID(), owner = UUID.randomUUID(), other = UUID.randomUUID();
			db.update("INSERT INTO zincc.organization VALUES(?)", org);
			db.update("INSERT INTO zincc.workspace VALUES(?,?,'pilot')", w, org);
			db.update("INSERT INTO zincc.principal VALUES(?),(?)", owner, other);
			db.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner'),(?,?,'member')", w, owner, w, other);
			var s = new IntegrationStore.Scope(w, owner);
			var env = new MockEnvironment();
			var store = new IntegrationStore(pg.getDatabase("pilot", "postgres"), new ProviderClient(env, json), env,
					json);
			var catalog = mock(ToolCatalog.class);
			var models = mock(ModelGateway.class);
			var desk = new ToolDesk(store, catalog, mock(ToolTransport.class), models, null, json);
			var tool = new Item("notion", "NOTION_FIND", "Find", "", false);
			when(catalog.spec("notion", "NOTION_FIND"))
				.thenReturn(new Spec(tool, json.readTree("{\"properties\":{\"query\":{\"type\":\"string\"}}}"), "v1"));
			when(catalog.active(eq("notion"), any())).thenReturn(true);
			String args = "{\"query\":\"abc\"}";
			var preview = new Request("preview", null, "notion", "NOTION_FIND", null, null, args, null);
			assertThatThrownBy(() -> desk.handle(s, preview)).hasMessageContaining("409");
			db.update("INSERT INTO zincc.tool_link VALUES(?,?,'notion','trs_one','a')", w, owner);
			UUID ticket = (UUID) ((Map<?, ?>) desk.handle(s, preview)).get("ticket");
			var command = new Request("execute", null, "notion", "NOTION_FIND", null, null, args, ticket);
			assertThatThrownBy(() -> desk.handle(new IntegrationStore.Scope(w, other), command))
				.hasMessageContaining("409");
			assertThatThrownBy(() -> desk.handle(s,
					new Request("execute", null, "notion", "NOTION_FIND", null, null, "{}", ticket)))
				.hasMessageContaining("409");
			db.update("UPDATE zincc.tool_link SET account_id='changed'");
			assertThatThrownBy(() -> desk.handle(s, command)).hasMessageContaining("409");
			db.update("UPDATE zincc.tool_link SET account_id='a'");
			when(catalog.execute(eq(tool), any(), any())).thenThrow(ToolTransport.unavailable());
			assertThatThrownBy(() -> desk.handle(s, command)).hasMessageContaining("502");
			assertThatThrownBy(() -> desk.handle(s, command)).hasMessageContaining("409");
			verify(catalog, times(1)).execute(eq(tool), any(), any());
			assertThat(db.queryForObject("SELECT state FROM zincc.tool_ticket", String.class)).isEqualTo("submitted");
			var explain = new Request("explain", null, null, null, null, "local", "approved excerpt", ticket);
			assertThatThrownBy(() -> desk.handle(s, explain)).hasMessageContaining("409");
			db.update("UPDATE zincc.tool_ticket SET state='completed'");
			assertThatThrownBy(() -> desk.handle(new IntegrationStore.Scope(w, other), explain))
				.hasMessageContaining("409");
			when(models.text(eq("local"), contains("approved excerpt")))
				.thenReturn(reactor.core.publisher.Mono.just(new ModelGateway.Result(null, "summary", null, "stop")));
			assertThat(desk.handle(s, explain)).isEqualTo(Map.of("result", "summary"));
			assertThatThrownBy(() -> desk.handle(s, explain)).hasMessageContaining("409");
			verify(models, times(1)).text(anyString(), anyString());
		}
	}

}
