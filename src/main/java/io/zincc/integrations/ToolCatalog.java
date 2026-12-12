package io.zincc.integrations;

import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Function;
import java.util.function.Supplier;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import static io.zincc.integrations.IntegrationStore.*;
import static io.zincc.integrations.ToolTransport.unavailable;

@Component
@Profile("agents & oidc")
class ToolCatalog {

	record Item(String app, String slug, String name, String description, boolean publicTool) {
	}

	record Page(List<Item> items, String cursor, int total) {
	}

	record Spec(Item tool, JsonNode schema, String version) {
	}

	record Link(String session, String account, String url) {
	}

	private record Cached(Object value, long until) {
	}

	private final Map<String, Cached> cache = new LinkedHashMap<>(64, 0.75f, true);

	private final ToolTransport transport;

	ToolCatalog(ToolTransport transport) {
		this.transport = transport;
	}

	// Only non-personal metadata may cross requests. Never cache a task, account, search
	// ranking or result.
	private <T> T cached(String key, Class<T> type, Supplier<T> load) {
		synchronized (cache) {
			var match = cache.get(key);
			if (match != null && match.until > System.nanoTime())
				return type.cast(match.value);
		}
		T value = load.get();
		synchronized (cache) {
			cache.put(key, new Cached(value, System.nanoTime() + 300_000_000_000L));
			if (cache.size() > 128)
				cache.remove(cache.keySet().iterator().next());
		}
		return value;
	}

	static String app(String app) {
		if (app == null || !app.matches("[a-z0-9][a-z0-9_-]{0,99}") || app.startsWith("composio"))
			throw bad("Invalid app");
		return app;
	}

	static String slug(String value) {
		if (value == null || !value.matches("[A-Z0-9][A-Z0-9_-]{0,199}") || value.startsWith("COMPOSIO_"))
			throw bad("Choose a provider action");
		return value;
	}

	static String shortText(String value, int length) {
		if (value.length() <= length)
			return value;
		return value.substring(0, Character.isHighSurrogate(value.charAt(length - 1)) ? length - 1 : length) + "…";
	}

	static String encode(String s) {
		return URLEncoder.encode(s, StandardCharsets.UTF_8);
	}

	private static String str(JsonNode n, String key) {
		return n.path(key).asString("");
	}

	String create(String toolkit) {
		var config = new HashMap<String, Object>();
		config.put("user_id", "zincc-" + UUID.randomUUID());
		config.put("workbench", Map.of("enable", false));
		config.put("proxy_execute", Map.of("enable", false));
		if (toolkit != null)
			config.put("toolkits", Map.of("enable", List.of(app(toolkit))));
		var id = str(transport.session("POST", "", config), "session_id");
		if (!id.matches("trs_[a-zA-Z0-9_-]+"))
			throw unavailable();
		return id;
	}

	void delete(String id) {
		transport.session("DELETE", "/" + id, null);
	}

	<T> T temporary(String toolkit, Function<String, T> fn) {
		var sid = create(toolkit);
		try {
			return fn.apply(sid);
		}
		finally {
			delete(sid);
		}
	}

	Page browse(String app, String query, String cursor) {
		if (app.startsWith("mcp.")) {
			var server = transport.server(app);
			var rows = new ArrayList<Item>();
			for (var t : new ContextTools(transport, server).tools()) {
				var item = mcpSpec(server, t).tool();
				if ((item.name + " " + item.slug + " " + item.description).toLowerCase(Locale.ROOT)
					.contains(query.toLowerCase(Locale.ROOT)))
					rows.add(item);
			}
			return new Page(rows, "", rows.size());
		}
		if (!transport.enabled(false))
			throw conflict("Composio unavailable");
		String params = "?limit=12" + (query.isBlank() ? "" : "&search=" + encode(query))
				+ (cursor.isBlank() ? "" : "&cursor=" + encode(cursor));
		Supplier<Page> read = () -> {
			boolean apps = app.isEmpty();
			var data = apps ? temporary(null, sid -> transport.session("GET", "/" + sid + "/toolkits" + params, null))
					: transport.composio("GET", "/api/v3.1/tools" + params + "&toolkit_slug=" + encode(app(app)), null);
			List<Item> items = new ArrayList<>();
			for (var row : data.path("items")) {
				String key = str(row, "slug");
				if (apps) {
					if (key.matches("[a-z0-9][a-z0-9_-]{0,99}") && !key.startsWith("composio"))
						items.add(new Item(key, "", str(row, "name"),
								shortText(str(row.path("meta"), "description"), 170),
								row.path("is_no_auth").asBoolean(false)));
				}
				else if (!row.path("is_deprecated").asBoolean(false) && !key.startsWith("COMPOSIO_")
						&& app.equals(str(row.path("toolkit"), "slug")))
					items.add(item(row));
			}
			return new Page(items, str(data, "next_cursor"), data.path("total_items").asInt(items.size()));
		};
		return query.isBlank() ? cached("browse/" + app + "/" + cursor, Page.class, read) : read.get();
	}

	private static final java.util.regex.Pattern APP = java.util.regex.Pattern.compile(
			"(?iu)\\b(?:via|using|from|on|in|with)\\s+(?:the\\s+)?([a-z0-9._-]+(?: +[a-z0-9._-]+){0,3})\\s+(?:app|connector|plugin)\\b");

	static String namedApp(String goal, String hint) {
		var m = APP.matcher(goal);
		String name = Objects.toString(hint, "").strip();
		while (m.find())
			name = m.group(1);
		name = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
		if (name.length() < 2 || name.length() > 64 || name.startsWith("composio"))
			return "";
		String[] words = goal.toLowerCase(Locale.ROOT).split("[^a-z0-9]+");
		for (int i = 0; i < words.length; i++) {
			String phrase = "";
			for (int j = i; j < Math.min(words.length, i + 4); j++) {
				phrase += words[j];
				if (phrase.equals(name))
					return name;
			}
		}
		return "";
	}

	// The global semantic search can match a similar action in an unrelated app.
	// When the user supplied a name, never silently widen that boundary.
	Page focused(String app, String goal) {
		var wanted = new HashSet<>(Arrays.asList(goal.toLowerCase(Locale.ROOT).split("[^a-z0-9]+")));
		wanted.removeAll(Set.of("the", "an", "my", "our", "from", "in", "and", "to", "for", "on", "a", "using", "app",
				"me", "with", "of", "via", "get"));
		wanted.removeIf(word -> !word.isEmpty() && app.contains(word));
		var items = new ArrayList<Item>();
		String cursor = "";
		for (int i = 0; i < 3; i++) {
			var page = browse(app, "", cursor);
			items.addAll(page.items);
			cursor = page.cursor;
			if (cursor.isBlank())
				break;
		}
		if (!cursor.isBlank()) {
			var ranked = temporary(app, sid -> match(goal, sid));
			for (var suggestion : ranked.items)
				if (suggestion.app.equals(app) && items.stream().noneMatch(it -> it.slug.equals(suggestion.slug)))
					items.add(suggestion);
		}
		var scores = new HashMap<String, Integer>();
		for (var item : items) {
			var tokens = new HashSet<>(
					Arrays.asList((item.slug + " " + item.name).toLowerCase(Locale.ROOT).split("[^a-z0-9]+")));
			tokens.retainAll(wanted);
			var slugTerms = new HashSet<>(Arrays.asList(item.slug.toLowerCase(Locale.ROOT).split("[^a-z0-9]+")));
			slugTerms.retainAll(wanted);
			int score = slugTerms.size() * 100 + tokens.size() * 10;
			for (String term : wanted)
				if (term.length() > 3 && item.description.toLowerCase(Locale.ROOT).contains(term))
					score++;
			scores.put(item.slug, score);
		}
		items.removeIf(it -> scores.get(it.slug) == 0);
		items.sort(Comparator.comparingInt((Item it) -> scores.get(it.slug)).reversed());
		return new Page(items.stream().limit(6).toList(), "", items.size());
	}

	Page search(String goal) {
		if (goal.isBlank())
			throw bad("Describe a task");
		if (goal.matches("[A-Z0-9]+_[A-Z0-9_]+")) {
			var exact = spec("", goal);
			return new Page(List.of(exact.tool), "", 1);
		}
		return temporary(null, sid -> match(goal, sid));
	}

	private Page match(String goal, String sid) {
		var response = transport.session("POST", "/" + sid + "/search",
				Map.of("queries", List.of(Map.of("use_case", goal))));
		if (!response.path("success").asBoolean(false))
			throw unavailable();
		var results = response.path("results").path(0);
		var slugs = new LinkedHashSet<String>();
		for (String group : List.of("primary_tool_slugs", "related_tool_slugs"))
			for (var value : results.path(group)) {
				var key = value.asString("");
				if (key.matches("[A-Z0-9][A-Z0-9_-]{0,199}") && !key.startsWith("COMPOSIO_"))
					slugs.add(key);
			}
		List<Item> matches = new ArrayList<>();
		for (String key : slugs.stream().limit(6).toList()) {
			var node = response.path("tool_schemas").path(key);
			String toolkit = str(node, "toolkit");
			if (!toolkit.matches("[a-z0-9_-]+"))
				toolkit = str(node, "toolkit_slug");
			if (toolkit.isBlank())
				toolkit = str(node.path("toolkit"), "slug");
			if (toolkit.isBlank())
				toolkit = key.split("_")[0].toLowerCase(Locale.ROOT);
			matches.add(new Item(toolkit, key, node.path("name").asString(key),
					shortText(str(node, "description"), 190), false));
		}
		return new Page(matches, "", slugs.size());
	}

	private Item item(JsonNode n) {
		return new Item(app(str(n.path("toolkit"), "slug")), slug(str(n, "slug")), str(n, "name"),
				shortText(str(n, "description"), 300), n.path("no_auth").asBoolean(false));
	}

	private Spec mcpSpec(ToolTransport.Server s, JsonNode tool) {
		var slug = str(tool, "name");
		return new Spec(new Item(s.app(), slug, tool.path("title").asString(slug),
				shortText(str(tool, "description"), 300), true), tool.path("inputSchema"), "2025-11-25 · " + s.url());
	}

	Spec spec(String app, String action) {
		if (app.startsWith("mcp.")) {
			var server = transport.server(app);
			if (!server.tools().contains(action))
				throw missing();
			for (var t : new ContextTools(transport, server).tools()) {
				if (action.equals(str(t, "name")))
					return mcpSpec(server, t);
			}
			throw unavailable();
		}
		boolean mcp = "context.dev".equals(app);
		if (!transport.enabled(mcp))
			throw conflict("Provider disabled");
		if (mcp) {
			if (!ContextTools.READS.contains(action))
				throw bad("Unsupported MCP tool");
			return cached("context/" + action, Spec.class, () -> {
				for (var tool : new ContextTools(transport).tools()) {
					if (action.equals(str(tool, "name")))
						return new Spec(new Item(app, action, action, shortText(str(tool, "description"), 300), true),
								tool.path("inputSchema"), "2025-11-25");
				}
				throw unavailable();
			});
		}
		return cached("spec/" + slug(action), Spec.class, () -> {
			var row = transport.composio("GET", "/api/v3.1/tools/" + action, null);
			if (!action.equals(str(row, "slug")) || row.path("is_deprecated").asBoolean(false)
					|| !row.path("input_parameters").isObject())
				throw unavailable();
			return new Spec(item(row), row.path("input_parameters"), str(row, "version"));
		});
	}

	Link connect(String app) {
		String sid = create(app);
		try {
			var data = transport.session("POST", "/" + sid + "/link", Map.of("toolkit", app));
			URI url = URI.create(str(data, "redirect_url"));
			String host = url.getHost(), account = str(data, "connected_account_id");
			if (!"https".equals(url.getScheme())
					|| host == null || url.getUserInfo() != null || !(host.equals("composio.dev")
							|| host.endsWith(".composio.dev") || host.equals("connect.composio.app"))
					|| !account.matches("[A-Za-z0-9_-]+"))
				throw unavailable();
			return new Link(sid, account, url.toString());
		}
		catch (RuntimeException failure) {
			delete(sid);
			throw failure;
		}
	}

	boolean active(String app, Link link) {
		for (var item : transport.session("GET", "/" + link.session + "/toolkits", null).path("items")) {
			var account = item.path("connected_account");
			if (app.equals(str(item, "slug")) && link.account.equals(str(account, "id"))
					&& "ACTIVE".equalsIgnoreCase(str(account, "status")))
				return true;
		}
		return false;
	}

	JsonNode execute(Item tool, Link link, JsonNode args) {
		if (tool.app.startsWith("mcp."))
			return new ContextTools(transport, transport.server(tool.app)).call(tool.slug, args);
		if (tool.app.equals("context.dev"))
			return new ContextTools(transport).call(tool.slug, args);
		if (tool.publicTool)
			return temporary(tool.app, sid -> dispatch(tool, sid, args));
		transport.session("PATCH", "/" + link.session,
				Map.of("connected_accounts", Map.of(tool.app, List.of(link.account))));
		return dispatch(tool, link.session, args);
	}

	private JsonNode dispatch(Item tool, String session, JsonNode args) {
		var result = transport.session("POST", "/" + session + "/execute",
				Map.of("tool_slug", tool.slug, "arguments", args));
		if (!"completed".equals(str(result, "result_type")) || !str(result, "error").isBlank()
				|| !result.hasNonNull("data") || result.path("data").path("successful").isBoolean()
						&& !result.path("data").path("successful").asBoolean())
			throw unavailable();
		return result.path("data");
	}

}
