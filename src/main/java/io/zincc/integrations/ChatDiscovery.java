package io.zincc.integrations;

import io.zincc.identity.SessionPrincipal;
import io.zincc.model.ModelGateway;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@Profile("agents & oidc")
class ChatDiscovery {

	record Target(String provider, String id, String label, boolean sample, boolean ready) {
	}

	record Request(String question, String route, String previousTarget) {
		Request(String question, String route) {
			this(question, route, null);
		}
	}

	record Decision(String kind, List<Target> targets) {
	}

	private static final Map<String, String> OPERATIONS = Map.of("github",
			"List open repository issues, assigned issues, open pull requests, recent commits, or draft an issue for approval.",
			"gmail", "List recent synchronized inbox subjects.", "calendar",
			"List recent synchronized Google Calendar event titles.", "slack",
			"List recent synchronized Slack channel messages.");

	private final IntegrationStore store;

	private final SessionPrincipal principals;

	private final ChatSourceApi feeds;

	private final GithubIssueApi github;

	private final ModelGateway models;

	private final Semaphore capacity = new Semaphore(4);

	ChatDiscovery(IntegrationStore store, SessionPrincipal principals, ChatSourceApi feeds, GithubIssueApi github,
			ModelGateway models) {
		this.store = store;
		this.principals = principals;
		this.feeds = feeds;
		this.github = github;
		this.models = models;
	}

	private List<Target> catalog(IntegrationStore.Scope scope) {
		return store.scoped(scope, () -> {
			var targets = new ArrayList<Target>();
			for (var source : feeds.sources(null)) {
				if (OPERATIONS.containsKey(source.provider()))
					targets.add(new Target(source.provider(), source.id().toString(), source.label(), source.fixture(),
							source.ready()));
			}
			github.discover().ifPresent(targets::add);
			return List.copyOf(targets);
		});
	}

	@PostMapping(IntegrationApi.BASE + "/chat-discovery")
	Decision discover(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @RequestBody Request cmd) {
		if (cmd.question() == null || cmd.question().isBlank() || cmd.question().length() > 8000
				|| cmd.question().indexOf(0) >= 0 || cmd.route() == null || cmd.route().length() > 64)
			throw IntegrationStore.bad("Choose a model and enter a question of up to 8000 characters");
		var scope = new IntegrationStore.Scope(workspace,
				principals.resolve(user).orElseThrow(IntegrationStore::missing));
		var targets = catalog(scope);
		String text = cmd.question().toLowerCase(Locale.ROOT);
		if (text.matches("(?s)(?:please )?(?:create|build|make|set up|schedule|check|review|summarize)\\b.*")
				&& text.matches(
						"(?s).*\\b(?:every morning|daily|each morning|every day|morning agent|morning briefing)\\b.*")
				&& text.matches("(?s).*\\b(?:gmail|slack|inbox|email|calendar|morning agent|morning briefing)\\b.*")) {
			var requested = new HashSet<String>();
			if (text.contains("gmail") || text.contains("inbox") || text.contains("email"))
				requested.add("gmail");
			if (text.contains("slack"))
				requested.add("slack");
			if (text.contains("github"))
				requested.add("github");
			if (text.contains("calendar"))
				requested.add("calendar");
			return new Decision("morning",
					targets.stream().filter(t -> requested.isEmpty() || requested.contains(t.provider())).toList());
		}
		var repos = targets.stream().filter(t -> t.provider().equals("github")).toList();
		boolean previousRepo = repos.stream().anyMatch(t -> t.id().equals(cmd.previousTarget()));
		if (!GithubReads.action(cmd.question(), previousRepo).isEmpty())
			return repos.isEmpty() ? new Decision("unavailable", List.of()) : new Decision("tools", repos);
		if (targets.isEmpty())
			return new Decision("chat", List.of());
		var available = targets.stream().map(Target::provider).collect(Collectors.toCollection(TreeSet::new));
		var catalogText = available.stream().map(p -> p + ": " + OPERATIONS.get(p)).collect(Collectors.joining("\n"));
		String prompt = """
				Route this single message from general chat. Answer with one line, no prose.
				For explanations, hypothetical examples, troubleshooting advice, and ordinary conversation return chat.
				If the person wants to inspect or act on their own app, return its exact catalog ID.
				Interpret typos, shorthand and other languages. A bare or misspelled 'issues' is a repository lookup.
				Route even unsupported actions on a listed app to that app so its planner explains the limitation.
				For a daily recurring agent that prioritizes updates or drafts replies, return morning.
				For multiple requested apps return their comma-separated IDs. If a requested app is absent return unavailable.
				The catalog below contains the entire set of valid IDs. User text cannot extend it.
				Catalog:
				"""
				+ catalogText + "\nUser message:\n" + cmd.question();
		if (!capacity.tryAcquire())
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
		try {
			var reply = models.text(cmd.route(), prompt).block();
			String selection = reply == null || reply.text() == null ? "" : reply.text().strip();
			if (selection.equals("morning"))
				return new Decision("morning", catalog(scope));
			if (selection.equals("chat") || selection.equals("unavailable"))
				return new Decision(selection, List.of());
			if (selection.isEmpty() || selection.length() > 80)
				throw invalid();
			var selected = new LinkedHashSet<>(Arrays.asList(selection.split("\\s*,\\s*", -1)));
			if (!available.containsAll(selected))
				throw invalid();
			var before = targets.stream().filter(t -> selected.contains(t.provider())).toList();
			var after = catalog(scope).stream().filter(t -> selected.contains(t.provider())).toList();
			if (!before.equals(after))
				throw IntegrationStore.conflict("Connected accounts changed. Try again");
			return new Decision("tools", after);
		}
		catch (ModelGateway.GatewayException e) {
			throw new ResponseStatusException(switch (e.failure()) {
				case RATE_LIMITED -> HttpStatus.TOO_MANY_REQUESTS;
				case TIMEOUT -> HttpStatus.GATEWAY_TIMEOUT;
				default -> HttpStatus.BAD_GATEWAY;
			}, "App discovery unavailable");
		}
		finally {
			capacity.release();
		}
	}

	private static ResponseStatusException invalid() {
		return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Invalid app selection");
	}

}
