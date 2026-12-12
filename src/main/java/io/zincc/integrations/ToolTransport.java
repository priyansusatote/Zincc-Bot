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

	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();

	ToolTransport(Environment env, JsonMapper json) {
		this.env = env;
		this.json = json;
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
		return send(false, method, path, body, null).data();
	}

	JsonNode session(String method, String path, Object body) {
		return composio(method, "/api/v3.1/tool_router/session" + path, body);
	}

	Reply context(Object request, String session) {
		return send(true, "POST", "/mcp", request, session);
	}

	private Reply send(boolean mcp, String method, String path, Object body, String session) {
		if (!enabled(mcp))
			throw IntegrationStore.conflict("Hosted provider disabled");
		try {
			String host = mcp ? "https://mcp.context.dev" : "https://backend.composio.dev";
			var req = HttpRequest.newBuilder(URI.create(host + path))
				.timeout(Duration.ofSeconds(35))
				.header("Content-Type", "application/json");
			if (mcp) {
				req.header("Authorization", "Bearer " + env.getRequiredProperty(key(true)))
					.header("Accept", "application/json, text/event-stream");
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
