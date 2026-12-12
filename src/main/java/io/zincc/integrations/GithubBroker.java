package io.zincc.integrations;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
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
class GithubBroker {

	static final String LIST = "GITHUB_LIST_REPOSITORY_ISSUES", CREATE = "GITHUB_CREATE_AN_ISSUE";

	private static final String PULLS = "GITHUB_LIST_PULL_REQUESTS", COMMITS = "GITHUB_LIST_COMMITS";

	private static final Map<String, Object> TOOLS = Map.of("github",
			Map.of("enable", List.of(LIST, CREATE, PULLS, COMMITS)));

	private static final String BASE = "https://backend.composio.dev/api/v3.1/tool_router/session";

	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();

	private final JsonMapper json;

	private final Environment env;

	GithubBroker(JsonMapper json, Environment env) {
		this.json = json;
		this.env = env;
	}

	boolean enabled() {
		return !env.getProperty("zincc.local-only", Boolean.class, false)
				&& !env.getProperty("COMPOSIO_API_KEY", "").isBlank();
	}

	record Link(String session, String account, String url) {
	}

	record Issue(String title, String url) {
	}

	String repository() {
		String value = env.getProperty("ZINCC_GITHUB_REPOSITORY", "").strip();
		if (!value.matches("[A-Za-z0-9-]+/[A-Za-z0-9_.-]+") || value.endsWith("/.") || value.endsWith("/.."))
			return "";
		return value;
	}

	Link connect() {
		String sid = call("POST", "",
				Map.of("user_id", "zincc-" + UUID.randomUUID(), "toolkits", Map.of("enable", List.of("github")),
						"tools", TOOLS, "workbench", Map.of("enable", false), "proxy_execute", Map.of("enable", false)))
			.path("session_id")
			.asString("");
		if (!sid.matches("trs_[A-Za-z0-9_-]+"))
			throw unavailable();
		try {
			var response = call("POST", "/" + sid + "/link", Map.of("toolkit", "github"));
			var uri = URI.create(response.path("redirect_url").asString(""));
			var account = response.path("connected_account_id").asString("");
			if (!"https".equals(uri.getScheme())
					|| uri.getUserInfo() != null || uri.getHost() == null || !(uri.getHost().equals("composio.dev")
							|| uri.getHost().endsWith(".composio.dev") || uri.getHost().equals("connect.composio.app"))
					|| !account.matches("[A-Za-z0-9_-]+"))
				throw unavailable();
			return new Link(sid, account, uri.toString());
		}
		catch (RuntimeException ex) {
			remove(sid);
			throw ex;
		}
	}

	void remove(String session) {
		call("DELETE", "/" + session, null);
	}

	boolean active(String session, String account) {
		for (var toolkit : call("GET", "/" + session + "/toolkits", null).path("items")) {
			var connected = toolkit.path("connected_account");
			if (toolkit.path("slug").asString("").equals("github") && account.equals(connected.path("id").asString(""))
					&& "ACTIVE".equalsIgnoreCase(connected.path("status").asString(""))) {
				return true;
			}
		}
		return false;
	}

	List<Issue> list(String session, String account, String repo, String assignee) {
		Map<String, Object> fields = new HashMap<>(Map.of("state", "open", "per_page", 30));
		if (!assignee.isEmpty())
			fields.put("assignee", assignee);
		var data = execute(session, account, repo, LIST, fields);
		var rows = data.isArray() ? data : data.path("issues");
		if (!rows.isArray())
			rows = data.path("details");
		if (!rows.isArray())
			rows = data.path("data");
		if (!rows.isArray())
			throw unavailable();
		List<Issue> issues = new ArrayList<>();
		for (var row : rows)
			if (!row.hasNonNull("pull_request"))
				issues.add(issue(row, repo));
		return issues;
	}

	List<Issue> activity(String session, String account, String repo, String kind) {
		boolean pulls = kind.equals("pulls");
		if (!pulls && !kind.equals("commits"))
			throw unavailable();
		var data = execute(session, account, repo, pulls ? PULLS : COMMITS,
				pulls ? Map.of("state", "open", "per_page", 10) : Map.of("per_page", 10));
		return activityRows(data, repo, pulls);
	}

	static List<Issue> activityRows(JsonNode data, String repo, boolean pulls) {
		var rows = data;
		for (var name : List.of(pulls ? "pull_requests" : "commits", "details", "data", "items")) {
			if (!rows.isArray() && data.path(name).isArray())
				rows = data.path(name);
		}
		if (!rows.isArray())
			throw unavailable();
		var result = new ArrayList<Issue>();
		var urlPattern = java.util.regex.Pattern.compile("(?i)https://github\\.com/"
				+ java.util.regex.Pattern.quote(repo) + (pulls ? "/pull/[1-9][0-9]*" : "/commit/[0-9a-f]{40}"));
		for (var row : rows) {
			var url = row.path("html_url").asString("");
			var title = (pulls ? row.path("title") : row.path("commit").path("message")).asString("")
				.strip()
				.lines()
				.findFirst()
				.orElse("");
			if (!urlPattern.matcher(url).matches() || title.isBlank()
					|| (pulls && !"open".equals(row.path("state").asString(""))))
				throw unavailable();
			result.add(new Issue(title.substring(0,
					title.offsetByCodePoints(0, Math.min(240, title.codePointCount(0, title.length())))), url));
			if (result.size() == 10)
				break;
		}
		return result;
	}

	Issue create(String session, String account, String repo, String title, String body) {
		var data = execute(session, account, repo, CREATE, Map.of("title", title, "body", body));
		return issue(data.has("html_url") ? data : data.has("issue") ? data.path("issue") : data.path("details"), repo);
	}

	static Issue issue(JsonNode row, String repo) {
		String url = row.path("html_url").asString(""), title = row.path("title").asString("");
		if (title.isBlank() || !url
			.matches("(?i)https://github\\.com/" + java.util.regex.Pattern.quote(repo) + "/issues/[1-9][0-9]*"))
			throw unavailable();
		return new Issue(title, url);
	}

	private JsonNode execute(String session, String account, String repo, String slug, Map<String, Object> fields) {
		// Pin the member's grant here. A per-call account selector requires a
		// multi-account project.
		var patch = new HashMap<String, Object>();
		patch.put("connected_accounts", Map.of("github", List.of(account)));
		if (slug.equals(PULLS) || slug.equals(COMMITS))
			patch.put("tools", TOOLS);
		call("PATCH", "/" + session, patch);
		var args = new HashMap<>(fields);
		var parts = repo.split("/", 2);
		args.put("owner", parts[0]);
		args.put("repo", parts[1]);
		var r = call("POST", "/" + session + "/execute", Map.of("tool_slug", slug, "arguments", args));
		if (!r.path("result_type").asString("").equals("completed") || !r.path("error").asString("").isBlank())
			throw unavailable();
		return r.path("data");
	}

	private JsonNode call(String method, String path, Object payload) {
		if (!enabled())
			throw IntegrationStore.conflict("Hosted GitHub tools are unavailable");
		try {
			var req = HttpRequest.newBuilder(URI.create(BASE + path))
				.timeout(Duration.ofSeconds(30))
				.header("x-api-key", env.getRequiredProperty("COMPOSIO_API_KEY"))
				.header("Content-Type", "application/json")
				.method(method,
						payload == null ? HttpRequest.BodyPublishers.noBody()
								: HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload)))
				.build();
			var response = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
			try (var stream = response.body()) {
				if (method.equals("DELETE") && response.statusCode() == 404)
					return json.createObjectNode();
				if (response.statusCode() / 100 != 2)
					throw unavailable();
				byte[] bytes = stream.readNBytes(2_000_001);
				if (bytes.length > 2_000_000)
					throw unavailable();
				return bytes.length == 0 ? json.createObjectNode() : json.readTree(bytes);
			}
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw unavailable();
		}
		catch (java.io.IOException ex) {
			throw unavailable();
		}
	}

	static ResponseStatusException unavailable() {
		return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "GitHub provider result could not be confirmed");
	}

}
