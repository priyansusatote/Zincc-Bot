package io.zincc.integrations;

import io.zincc.identity.SessionPrincipal;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import static io.zincc.integrations.IntegrationStore.*;

@RestController
@Profile("agents & oidc")
@RequestMapping(IntegrationApi.BASE + "/github")
class GithubIssueApi {

	private final IntegrationStore store;

	private final GithubBroker broker;

	private final GithubIntentPlanner planner;

	private final SessionPrincipal principals;

	GithubIssueApi(IntegrationStore store, GithubBroker broker, SessionPrincipal principals,
			GithubIntentPlanner planner) {
		this.store = store;
		this.broker = broker;
		this.planner = planner;
		this.principals = principals;
	}

	record Connection(String session, String account) {
	}

	record Proposal(UUID id, String repository, String title, String body, String state, String url) {
	}

	record View(String repository, boolean enabled, boolean linked, List<Proposal> proposals) {
	}

	record Request(UUID attempt, String request, String route, String target) {
		Request(UUID attempt, String request, String route) {
			this(attempt, request, route, null);
		}
	}

	record Answer(List<GithubBroker.Issue> issues, Proposal proposal, String message, boolean needsAssignee,
			String assignee, String kind) {
		Answer(List<GithubBroker.Issue> issues, Proposal proposal, String message, boolean needsAssignee,
				String assignee) {
			this(issues, proposal, message, needsAssignee, assignee, "issues");
		}

		Answer(List<GithubBroker.Issue> issues, Proposal proposal, String message) {
			this(issues, proposal, message, false, "");
		}
	}

	private static final RowMapper<Proposal> ROW = (rs, n) -> new Proposal(rs.getObject("id", UUID.class),
			rs.getString("repository"), rs.getString("title"), rs.getString("body"), rs.getString("state"),
			rs.getString("url"));

	private Scope scope(OidcUser user, UUID w) {
		return new Scope(w, principals.resolve(user).orElseThrow(IntegrationStore::missing));
	}

	private Optional<Connection> connection() {
		return store.db
			.query("SELECT session_id,account_id FROM zincc.github_connection FOR SHARE",
					(rs, n) -> new Connection(rs.getString(1), rs.getString(2)))
			.stream()
			.findFirst();
	}

	private Connection required() {
		return connection().orElseThrow(() -> conflict("Connect GitHub first"));
	}

	private String targetId(Connection conn, String repo) {
		return UUID
			.nameUUIDFromBytes((repo + "\n" + conn.session() + "\n" + conn.account())
				.getBytes(java.nio.charset.StandardCharsets.UTF_8))
			.toString();
	}

	// Called inside the same principal-scoped transaction as feed discovery.
	Optional<ChatDiscovery.Target> discover() {
		String repo = broker.repository();
		if (repo.isEmpty() || !broker.enabled())
			return Optional.empty();
		return connection().map(c -> new ChatDiscovery.Target("github", targetId(c, repo), repo, false, true));
	}

	List<GithubBroker.Issue> openForBriefing(Scope scope, String target) {
		var c = store.scoped(scope, () -> {
			if (!discover().map(t -> t.id().equals(target)).orElse(false))
				throw conflict("Review the GitHub connection again");
			return required();
		});
		if (!broker.active(c.session(), c.account()))
			throw conflict("Reconnect GitHub");
		return broker.list(c.session(), c.account(), broker.repository(), "").stream().limit(3).toList();
	}

	@GetMapping
	View view(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace) {
		return store.scoped(scope(user, workspace), () -> new View(broker.repository(), broker
			.enabled() && !broker.repository().isEmpty(), connection().isPresent(), store.db.query(
					"SELECT p.* FROM zincc.github_proposal p JOIN zincc.github_connection c USING (session_id) WHERE repository=? ORDER BY created_at DESC LIMIT 10",
					ROW, broker.repository())));
	}

	@PostMapping("/connect")
	Map<String, String> connect(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace) {
		var s = scope(user, workspace);
		if (broker.repository().isEmpty())
			throw conflict("Configure a repository first");
		if (store.scoped(s, () -> connection().isPresent()))
			throw conflict("Disconnect the previous link before reconnecting");
		var link = broker.connect();
		try {
			store.scoped(s, () -> {
				int rows = store.db.update("INSERT INTO zincc.github_connection VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
						s.workspace(), s.owner(), link.session(), link.account());
				if (rows != 1)
					throw conflict("An account is already linked");
				return true;
			});
		}
		catch (RuntimeException ex) {
			broker.remove(link.session());
			throw ex;
		}
		return Map.of("url", link.url());
	}

	@PostMapping("/disconnect")
	void disconnect(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace) {
		var s = scope(user, workspace);
		var c = store.scoped(s, this::required);
		broker.remove(c.session());
		store.scoped(s, () -> {
			verify(c);
			store.db.update("UPDATE zincc.routine SET paused=true WHERE github_target IS NOT NULL");
			store.db.update(
					"UPDATE zincc.routine_run SET review_result=NULL,receipt='GitHub access withdrawn' WHERE routine_id IN (SELECT id FROM zincc.routine WHERE github_target IS NOT NULL)");
			return store.db.update("DELETE FROM zincc.github_connection WHERE session_id=?", c.session());
		});
	}

	@PostMapping("/ask")
	Answer ask(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @RequestBody Request cmd) {
		var s = scope(user, workspace);
		if (cmd.attempt() == null || cmd.request() == null || cmd.request().isBlank() || cmd.request().length() > 2200
				|| cmd.request().indexOf(0) >= 0)
			throw bad("Use a request of up to 2200 characters");
		String repo = broker.repository();
		if (repo.isEmpty())
			throw conflict("Configure a repository first");
		var c = store.scoped(s, this::required);
		if (cmd.target() != null && !cmd.target().equals(targetId(c, repo)))
			throw conflict("GitHub connection changed. Discover it again");
		if (!broker.active(c.session(), c.account()))
			throw conflict("Complete GitHub consent or reconnect");
		var previous = store.scoped(s, () -> {
			verify(c);
			return previous(cmd, c, repo);
		});
		if (previous != null)
			return new Answer(List.of(), previous, "");
		var intent = planner.interpret(cmd.route(), cmd.request());
		if (intent.action().equals("clarify"))
			return new Answer(List.of(), null,
					"Would you like to see the open issues or draft a new one? For a draft, tell me what happened.");
		if (intent.action().equals("unsupported"))
			return new Answer(List.of(), null,
					"This GitHub connection can list open issues, pull requests and recent commits, and draft a new issue for approval.");
		boolean activity = List.of("pulls", "commits").contains(intent.action());
		if (activity || intent.action().equals("list") || intent.action().equals("assigned")) {
			String login = intent.action().equals("assigned") ? GithubReads.handle(cmd.request()) : "";
			if (intent.action().equals("assigned") && login.isEmpty())
				return new Answer(List.of(), null, "Which GitHub username should I look up?", true, "");
			store.scoped(s, () -> {
				verify(c);
				return true;
			});
			var items = activity ? broker.activity(c.session(), c.account(), repo, intent.action())
					: broker.list(c.session(), c.account(), repo, login);
			return store.scoped(s, () -> {
				verify(c);
				return new Answer(items, null, "", false, login, activity ? intent.action() : "issues");
			});
		}
		String title = intent.title(), body = intent.body();
		return store.scoped(s, () -> {
			verify(c);
			store.db.update(
					"INSERT INTO zincc.github_proposal(id,workspace_id,owner_id,session_id,repository,title,body,request_hash) VALUES(?,?,?,?,?,?,?,sha256(convert_to(?,'UTF8'))) ON CONFLICT DO NOTHING",
					cmd.attempt(), s.workspace(), s.owner(), c.session(), repo, title, body, cmd.request());
			var saved = previous(cmd, c, repo);
			if (saved == null)
				throw conflict("Request ID already used");
			return new Answer(List.of(), saved, "");
		});
	}

	private Proposal previous(Request cmd, Connection c, String repo) {
		var rows = store.db.query(
				"SELECT * FROM zincc.github_proposal WHERE id=? AND session_id=? AND repository=? AND request_hash=sha256(convert_to(?,'UTF8'))",
				ROW, cmd.attempt(), c.session(), repo, cmd.request());
		if (!rows.isEmpty())
			return rows.getFirst();
		if (Boolean.TRUE.equals(store.db.queryForObject("SELECT EXISTS(SELECT 1 FROM zincc.github_proposal WHERE id=?)",
				Boolean.class, cmd.attempt())))
			throw conflict("Request ID already used");
		return null;
	}

	private void verify(Connection c) {
		if (!required().equals(c))
			throw conflict("Connection changed");
	}

	private Proposal proposal(UUID id, Connection c) {
		return store.db
			.query("SELECT * FROM zincc.github_proposal WHERE id=? AND session_id=? FOR UPDATE", ROW, id, c.session())
			.stream()
			.findFirst()
			.orElseThrow(IntegrationStore::missing);
	}

	@PostMapping("/approve/{id}")
	Proposal approve(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID id) {
		var s = scope(user, workspace);
		var c = store.scoped(s, this::required);
		if (!broker.active(c.session(), c.account()))
			throw conflict("GitHub grant unavailable");
		var p = store.scoped(s, () -> {
			verify(c);
			var row = proposal(id, c);
			if (!row.repository().equals(broker.repository()))
				throw conflict("Repository changed");
			if (row.state().equals("preview"))
				store.db.update("UPDATE zincc.github_proposal SET state='submitted' WHERE id=?", id);
			return row;
		});
		if (!p.state().equals("preview"))
			return p;
		// Claim commits before dispatch. A lost response stays submitted and cannot cause
		// a second issue.
		var issue = broker.create(c.session(), c.account(), p.repository(), p.title(), p.body());
		return store.scoped(s, () -> {
			verify(c);
			store.db.update("UPDATE zincc.github_proposal SET state='complete',url=? WHERE id=?", issue.url(), id);
			return proposal(id, c);
		});
	}

}
