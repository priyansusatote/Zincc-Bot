package io.zincc.integrations;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

class RegisteredMcpTest {

	@Test
	void workspaceScopedProtocolPaginatesAndFiltersBeforeCalling() throws Exception {
		var json = new JsonMapper();
		var calls = new AtomicInteger();
		var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/mcp", e -> {
			try (e) {
				var body = json.readTree(e.getRequestBody());
				var headers = e.getRequestHeaders();
				if (!"Bearer dedicated".equals(headers.getFirst("Authorization"))) {
					e.sendResponseHeaders(403, -1);
					return;
				}
				String method = body.path("method").asString("");
				if (!method.equals("initialize") && !"opaque".equals(headers.getFirst("Mcp-Session-Id"))) {
					e.sendResponseHeaders(400, -1);
					return;
				}
				if (method.equals("notifications/initialized")) {
					e.sendResponseHeaders(202, -1);
					return;
				}
				Object result = switch (method) {
					case "initialize" ->
						Map.of("protocolVersion", "2025-11-25", "capabilities", Map.of("tools", Map.of()));
					case "tools/list" -> body.path("params").has("cursor")
							? Map.of("tools",
									List.of(Map.of("name", "lookup", "inputSchema", Map.of("type", "object"))))
							: Map.of("tools", List.of(Map.of("name", "forbidden", "inputSchema", Map.of())),
									"nextCursor", "next");
					case "tools/call" -> Map.of("structuredContent", Map.of("count", calls.incrementAndGet()));
					default -> throw new IllegalArgumentException();
				};
				var data = json.writeValueAsBytes(Map.of("jsonrpc", "2.0", "id", body.get("id"), "result", result));
				e.getResponseHeaders().set("Mcp-Session-Id", "opaque");
				e.getResponseHeaders().set("Content-Type", "application/json");
				e.sendResponseHeaders(200, data.length);
				e.getResponseBody().write(data);
			}
		});
		server.start();
		try {
			var workspace = UUID.randomUUID();
			String config = """
					[{"id":"demo","workspace":"%s","url":"http://127.0.0.1:%d/mcp","tools":["lookup"]}]
					""".formatted(workspace, server.getAddress().getPort());
			var env = new MockEnvironment().withProperty("zincc.local-only", "true")
				.withProperty("ZINCC_MCP_SERVERS", config)
				.withProperty("ZINCC_MCP_DEMO_TOKEN", "dedicated")
				.withProperty("CONTEXT_DEV_API_KEY", "different");
			var t = new ToolTransport(env, json);
			assertThat(t.servers(workspace)).containsExactly("mcp.demo");
			assertThat(t.servers(UUID.randomUUID())).isEmpty();
			var c = new ToolCatalog(t);
			assertThat(c.browse("mcp.demo", "", "").items()).extracting(ToolCatalog.Item::slug)
				.containsExactly("lookup");
			assertThatThrownBy(() -> c.spec("mcp.demo", "forbidden")).hasMessageContaining("404");
			var spec = c.spec("mcp.demo", "lookup");
			assertThat(calls.get()).isZero();
			assertThat(c.execute(spec.tool(), null, json.createObjectNode()).path("count").asInt()).isEqualTo(1);
			env.setProperty("ZINCC_MCP_SERVERS", config.replace("http://127.0.0.1", "https://example.org"));
			assertThat(new ToolTransport(env, json).servers(workspace)).isEmpty();
		}
		finally {
			server.stop(0);
		}
	}

}
