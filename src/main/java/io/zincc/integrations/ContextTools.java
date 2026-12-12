package io.zincc.integrations;

import java.util.*;
import tools.jackson.databind.JsonNode;
import static io.zincc.integrations.ToolTransport.unavailable;

final class ContextTools {

	static final List<String> READS = List.of("web-search", "scholar-search", "get-news-search", "brand-search",
			"company-search");

	private final ToolTransport transport;

	private final String session;

	private final ToolTransport.Server server;

	private ToolTransport.Reply exchange(Object request, String sid) {
		return server == null ? transport.context(request, sid) : transport.mcp(server, request, sid);
	}

	ContextTools(ToolTransport transport) {
		this(transport, null);
	}

	ContextTools(ToolTransport transport, ToolTransport.Server server) {
		this.transport = transport;
		this.server = server;
		var init = exchange(request(1, "initialize", Map.of("protocolVersion", "2025-11-25", "capabilities", Map.of(),
				"clientInfo", Map.of("name", "Zincc", "version", "1"))), null);
		if (!"2025-11-25".equals(result(init.data(), 1).path("protocolVersion").asString("")))
			throw unavailable();
		session = init.session();
		exchange(Map.of("jsonrpc", "2.0", "method", "notifications/initialized"), session);
	}

	private static Map<String, Object> request(int id, String method, Object params) {
		return Map.of("jsonrpc", "2.0", "id", id, "method", method, "params", params);
	}

	static JsonNode result(JsonNode node, int id) {
		if (node.hasNonNull("error") || !node.path("id").isIntegralNumber() || node.path("id").asInt() != id
				|| !"2.0".equals(node.path("jsonrpc").asString("")) || !node.path("result").isObject()
				|| node.path("result").path("isError").asBoolean(false))
			throw unavailable();
		return node.path("result");
	}

	JsonNode tools() {
		var tools = new tools.jackson.databind.json.JsonMapper().createArrayNode();
		var cursors = new HashSet<String>();
		String cursor = "";
		for (int id = 2; id < 10; id++) {
			var page = result(
					exchange(request(id, "tools/list", cursor.isBlank() ? Map.of() : Map.of("cursor", cursor)), session)
						.data(),
					id);
			if (!page.path("tools").isArray())
				throw unavailable();
			for (var t : page.path("tools")) {
				if ((server == null ? READS.contains(t.path("name").asString(""))
						: server.tools().contains(t.path("name").asString(""))) && t.path("inputSchema").isObject())
					tools.add(t);
			}
			cursor = page.path("nextCursor").asString("");
			if (cursor.isBlank())
				return tools;
			if (cursor.length() > 1024 || !cursors.add(cursor))
				throw unavailable();
		}
		throw unavailable();
	}

	JsonNode call(String slug, JsonNode args) {
		if (!(server == null ? READS.contains(slug) : server.tools().contains(slug)))
			throw IntegrationStore.bad("Unsupported research operation");
		var r = result(exchange(request(3, "tools/call", Map.of("name", slug, "arguments", args)), session).data(), 3);
		if (r.hasNonNull("structuredContent"))
			return r.path("structuredContent");
		var value = r.path("content").path(0).path("text");
		if (!value.isString())
			throw unavailable();
		try {
			return new tools.jackson.databind.json.JsonMapper().readTree(value.asString());
		}
		catch (tools.jackson.core.JacksonException ignored) {
			return value;
		}
	}

}
