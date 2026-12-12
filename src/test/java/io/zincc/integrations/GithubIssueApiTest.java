package io.zincc.integrations;

import io.zincc.identity.SessionPrincipal;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class GithubIssueApiTest {

	@Test
	void activityIsScopedToTheApprovedRepositoryAndAction() {
		assertThat(GithubReads.action("Show me open PRs", false)).isEqualTo("pulls");
		assertThat(GithubReads.action("latest commits", false)).isEqualTo("commits");
		assertThat(GithubReads.action("delete commits", false)).isEmpty();
		var json = new JsonMapper();
		var pulls = json.valueToTree(
				List.of(Map.of("title", "Patch", "html_url", "https://github.com/demo/app/pull/13", "state", "open")));
		assertThat(GithubBroker.activityRows(pulls, "demo/app", true)).extracting(GithubBroker.Issue::title)
			.containsExactly("Patch");
		assertThatThrownBy(() -> GithubBroker.activityRows(pulls, "demo/other", true)).hasMessageContaining("502");
		assertThatThrownBy(() -> GithubBroker.activityRows(pulls, "demo/app", false)).hasMessageContaining("502");
		var commits = json.valueToTree(
				Map.of("commits", List.of(Map.of("html_url", "https://github.com/demo/app/commit/" + "a".repeat(40),
						"commit", Map.of("message", "New release\nprivate details")))));
		assertThat(GithubBroker.activityRows(commits, "demo/app", false)).extracting(GithubBroker.Issue::title)
			.containsExactly("New release");
	}

	@Test
	void approvalClaimsOnceEvenWhenTheProviderReplyIsLost() throws Exception {
		try (var pg = EmbeddedPostgres.builder().setServerConfig("listen_addresses", "127.0.0.1").start()) {
			var admin = new JdbcTemplate(pg.getPostgresDatabase());
			admin.execute("CREATE ROLE zincc_reader NOLOGIN");
			admin.execute("CREATE ROLE pilot LOGIN IN ROLE zincc_reader");
			Flyway.configure().dataSource(pg.getPostgresDatabase()).defaultSchema("zincc").load().migrate();
			var org = UUID.randomUUID();
			var w = UUID.randomUUID();
			var a = UUID.randomUUID();
			var b = UUID.randomUUID();
			admin.update("INSERT INTO zincc.organization VALUES(?)", org);
			admin.update("INSERT INTO zincc.workspace VALUES(?,?,'pilot')", w, org);
			admin.update("INSERT INTO zincc.principal VALUES(?),(?)", a, b);
			admin.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner'),(?,?,'member')", w, a, w, b);
			var json = new JsonMapper();
			var env = new MockEnvironment();
			var store = new IntegrationStore(pg.getDatabase("pilot", "postgres"), new ProviderClient(env, json), env,
					json);
			var broker = mock(GithubBroker.class);
			var principals = mock(SessionPrincipal.class);
			when(principals.resolve(null)).thenReturn(Optional.of(a));
			String repo = "priyansu070/test", sid = "trs_test", acct = "ca_test";
			when(broker.repository()).thenReturn(repo);
			when(broker.connect()).thenReturn(new GithubBroker.Link(sid, acct, "https://connect.composio.dev/example"));
			when(broker.active(sid, acct)).thenReturn(true);
			var planner = mock(GithubIntentPlanner.class);
			when(planner.interpret("route", "issuess")).thenReturn(new GithubIntentPlanner.Intent("list", "", ""));
			when(planner.interpret("route", "login is broken, log it"))
				.thenReturn(new GithubIntentPlanner.Intent("draft", "Bug", "Steps to reproduce"));
			when(planner.interpret("route", "track the timeout"))
				.thenReturn(new GithubIntentPlanner.Intent("draft", "Timeout", ""));
			var api = new GithubIssueApi(store, broker, principals, planner);
			api.connect(null, w);
			when(broker.enabled()).thenReturn(true);
			var target = store.scoped(new IntegrationStore.Scope(w, a), () -> api.discover().orElseThrow());
			assertThat(store.scoped(new IntegrationStore.Scope(w, b), api::discover)).isEmpty();
			assertThatThrownBy(() -> api.ask(null, w,
					new GithubIssueApi.Request(UUID.randomUUID(), "issuess", "route", "stale-target")))
				.hasMessageContaining("409");
			verifyNoInteractions(planner);
			var issue = new GithubBroker.Issue("Bug", "https://github.com/" + repo + "/issues/1");
			when(broker.list(sid, acct, repo, "")).thenReturn(List.of(issue));
			assertThat(api.ask(null, w, new GithubIssueApi.Request(UUID.randomUUID(), "issuess", "route", target.id()))
				.issues()).containsExactly(issue);
			when(planner.interpret("route", "PRs")).thenReturn(new GithubIntentPlanner.Intent("pulls", "", ""));
			when(broker.activity(sid, acct, repo, "pulls")).thenReturn(List.of());
			assertThat(
					api.ask(null, w, new GithubIssueApi.Request(UUID.randomUUID(), "PRs", "route", target.id())).kind())
				.isEqualTo("pulls");
			verify(broker).activity(sid, acct, repo, "pulls");
			var id = UUID.randomUUID();
			when(planner.interpret("route", "only mine?"))
				.thenReturn(new GithubIntentPlanner.Intent("assigned", "", ""));
			assertThat(api.ask(null, w, new GithubIssueApi.Request(UUID.randomUUID(), "only mine?", "route"))
				.needsAssignee()).isTrue();
			String filtered = "open issues assigned to @dev-user";
			when(planner.interpret("route", filtered)).thenReturn(new GithubIntentPlanner.Intent("assigned", "", ""));
			when(broker.list(sid, acct, repo, "dev-user")).thenReturn(List.of(issue));
			var assigned = api.ask(null, w, new GithubIssueApi.Request(UUID.randomUUID(), filtered, "route"));
			assertThat(assigned.assignee()).isEqualTo("dev-user");
			assertThat(assigned.issues()).containsExactly(issue);
			var request = new GithubIssueApi.Request(id, "login is broken, log it", "route");
			assertThat(api.ask(null, w, request).proposal().state()).isEqualTo("preview");
			assertThat(api.ask(null, w, request).proposal().id()).isEqualTo(id);
			verify(planner, times(1)).interpret("route", "login is broken, log it");
			assertThatThrownBy(() -> api.ask(null, w, new GithubIssueApi.Request(id, "file another bug", "route")))
				.hasMessageContaining("409");
			verify(broker, never()).create(anyString(), anyString(), anyString(), anyString(), anyString());
			when(principals.resolve(null)).thenReturn(Optional.of(b));
			assertThat(api.view(null, w).proposals()).isEmpty();
			assertThatThrownBy(() -> api.approve(null, w, id)).hasMessageContaining("409");
			when(principals.resolve(null)).thenReturn(Optional.of(a));
			when(broker.create(sid, acct, repo, "Bug", "Steps to reproduce")).thenReturn(issue);
			assertThat(api.approve(null, w, id).url()).isEqualTo(issue.url());
			assertThat(api.approve(null, w, id).url()).isEqualTo(issue.url());
			verify(broker, times(1)).create(sid, acct, repo, "Bug", "Steps to reproduce");
			var lost = UUID.randomUUID();
			api.ask(null, w, new GithubIssueApi.Request(lost, "track the timeout", "route"));
			when(broker.create(sid, acct, repo, "Timeout", "")).thenThrow(GithubBroker.unavailable());
			assertThatThrownBy(() -> api.approve(null, w, lost)).hasMessageContaining("502");
			assertThat(api.approve(null, w, lost).state()).isEqualTo("submitted");
			verify(broker, times(1)).create(sid, acct, repo, "Timeout", "");
			api.disconnect(null, w);
			assertThatThrownBy(() -> api.ask(null, w, request)).hasMessageContaining("409");
		}
	}

}
