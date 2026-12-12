package io.zincc.integrations;

import java.util.*;
import tools.jackson.databind.JsonNode;
import static io.zincc.integrations.ToolTransport.unavailable;

final class ContextTools {

	static final List<String> READS = List.of("web-search", "scholar-search", "get-news-search", "brand-search",
			"company-search");

	private final ToolTransport transport;

	private final String session;

	ContextTools(ToolTransport transport) {
		this.transport = transport;
		var init = transport.context(request(1, "initialize", Map.of("protocolVersion", "2025-11-25", "capabilities",
				Map.of(), "clientInfo", Map.of("name", "Zincc", "version", "1"))), null);
		if (!"2025-11-25".equals(result(init.data(), 1).path("protocolVersion").asString("")))
			throw unavailable();
		session = init.session();
		transport.context(Map.of("jsonrpc", "2.0", "method", "notifications/initialized"), session);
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
		var tools = result(transport.context(request(2, "tools/list", Map.of()), session).data(), 2).path("tools");
		if (!tools.isArray())
			throw unavailable();
		return tools;
	}

	JsonNode call(String slug, JsonNode args) {
		if (!READS.contains(slug))
			throw IntegrationStore.bad("Unsupported research operation");
		var r = result(
				transport.context(request(3, "tools/call", Map.of("name", slug, "arguments", args)), session).data(),
				3);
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
