package io.zincc.integrations;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
@Profile("agents & oidc")
class ToolTransport {

	private final Environment env;

	private final JsonMapper json;

	record Server(String id, UUID workspace, URI url, Set<String> tools) {
		Server {
			if (id == null || !id.matches("[a-z][a-z0-9_]{0,30}") || workspace == null || url == null
					|| url.getHost() == null || url.getUserInfo() != null || url.getFragment() != null
					|| url.getQuery() != null
					|| !(url.getScheme().equals("https")
							|| url.getScheme().equals("http") && url.getHost().equals("127.0.0.1"))
					|| tools == null || tools.isEmpty() || tools.size() > 100
					|| tools.stream().anyMatch(t -> !t.matches("[a-zA-Z0-9_.-]{1,128}")))
				throw new IllegalArgumentException("Invalid MCP registration");
			tools = Set.copyOf(tools);
		}

		String app() {
			return "mcp." + id;
		}
	}

	private final Map<String, Server> configured;

	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();

	ToolTransport(Environment env, JsonMapper json) {
		this.env = env;
		this.json = json;
		try {
			var registry = new LinkedHashMap<String, Server>();
			for (var s : json.readValue(env.getProperty("ZINCC_MCP_SERVERS", "[]"), Server[].class)) {
				if (registry.put(s.app(), s) != null || registry.size() > 12)
					throw new IllegalArgumentException();
			}
			configured = Map.copyOf(registry);
		}
		catch (RuntimeException ex) {
			throw new IllegalArgumentException("Invalid ZINCC_MCP_SERVERS");
		}
	}

	List<String> servers(UUID workspace) {
		return configured.values()
			.stream()
			.filter(s -> s.workspace.equals(workspace) && available(s))
			.map(Server::app)
			.sorted()
			.toList();
	}

	private boolean available(Server s) {
		return !env.getProperty("zincc.local-only", Boolean.class, false) || s.url.getHost().equals("127.0.0.1");
	}

	Server server(String app) {
		var s = configured.get(app);
		if (s == null || !available(s))
			throw IntegrationStore.missing();
		return s;
	}

	Reply mcp(Server s, Object body, String session) {
		if (!server(s.app()).equals(s))
			throw IntegrationStore.missing();
		return send(true, "POST", "", body, session, s);
	}

	boolean enabled(boolean mcp) {
		return !env.getProperty("zincc.local-only", Boolean.class, false) && !env.getProperty(key(mcp), "").isBlank();
	}

	private String key(boolean mcp) {
		return mcp ? "CONTEXT_DEV_API_KEY" : "COMPOSIO_API_KEY";
	}

	record Reply(JsonNode data, String session) {
	}

	JsonNode composio(String method, String path, Object body) {
		return send(false, method, path, body, null, null).data();
	}

	JsonNode session(String method, String path, Object body) {
		return composio(method, "/api/v3.1/tool_router/session" + path, body);
	}

	Reply context(Object request, String session) {
		return send(true, "POST", "/mcp", request, session, null);
	}

	private Reply send(boolean mcp, String method, String path, Object body, String session, Server server) {
		if (server == null && !enabled(mcp))
			throw IntegrationStore.conflict("Hosted provider disabled");
		try {
			String host = mcp ? "https://mcp.context.dev" : "https://backend.composio.dev";
			var req = HttpRequest.newBuilder(server == null ? URI.create(host + path) : server.url)
				.timeout(Duration.ofSeconds(35))
				.header("Content-Type", "application/json");
			if (mcp) {
				String token = server == null ? env.getRequiredProperty(key(true)) : env
					.getProperty("ZINCC_MCP_" + server.id.toUpperCase(Locale.ROOT).replace('-', '_') + "_TOKEN", "");
				if (!token.isBlank())
					req.header("Authorization", "Bearer " + token);
				req.header("Accept", "application/json, text/event-stream");
				if (session != null) {
					req.header("MCP-Protocol-Version", "2025-11-25");
					if (!session.isEmpty())
						req.header("Mcp-Session-Id", session);
				}
			}
			else
				req.header("x-api-key", env.getRequiredProperty(key(false)));
			req.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
					: HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
			var response = http.send(req.build(),
					HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(), 3_000_000));
			if (response.statusCode() == 429)
				throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
			if (response.statusCode() / 100 != 2 && !(method.equals("DELETE") && response.statusCode() == 404))
				throw unavailable();
			String data = new String(response.body(), StandardCharsets.UTF_8);
			if (mcp && response.headers().firstValue("Content-Type").orElse("").startsWith("text/event-stream"))
				data = data.lines()
					.filter(l -> l.startsWith("data:"))
					.map(l -> l.substring(5).strip())
					.filter(l -> !l.isBlank())
					.reduce((a, b) -> b)
					.orElseThrow(ToolTransport::unavailable);
			return new Reply(data.isBlank() ? json.createObjectNode() : json.readTree(data),
					response.headers().firstValue("Mcp-Session-Id").orElse(""));
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw unavailable();
		}
		catch (java.io.IOException | tools.jackson.core.JacksonException ex) {
			throw unavailable();
		}
	}

	static ResponseStatusException unavailable() {
		return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Tool response unavailable");
	}

}
