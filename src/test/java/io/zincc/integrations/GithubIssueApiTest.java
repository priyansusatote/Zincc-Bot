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
			var api = new GithubIssueApi(store, broker, principals);
			api.connect(null, w);
			var issue = new GithubBroker.Issue("Bug", "https://github.com/" + repo + "/issues/1");
			when(broker.list(sid, acct, repo)).thenReturn(List.of(issue));
			assertThat(api.ask(null, w, new GithubIssueApi.Request(UUID.randomUUID(), "Show my open issues")).issues())
				.containsExactly(issue);
			var id = UUID.randomUUID();
			var request = new GithubIssueApi.Request(id, "Create an issue for Bug\nSteps to reproduce");
			assertThat(api.ask(null, w, request).proposal().state()).isEqualTo("preview");
			assertThat(api.ask(null, w, request).proposal().id()).isEqualTo(id);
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
			api.ask(null, w, new GithubIssueApi.Request(lost, "Draft an issue for Timeout"));
			when(broker.create(sid, acct, repo, "Timeout", "")).thenThrow(GithubBroker.unavailable());
			assertThatThrownBy(() -> api.approve(null, w, lost)).hasMessageContaining("502");
			assertThat(api.approve(null, w, lost).state()).isEqualTo("submitted");
			verify(broker, times(1)).create(sid, acct, repo, "Timeout", "");
			api.disconnect(null, w);
			assertThatThrownBy(() -> api.ask(null, w, request)).hasMessageContaining("409");
		}
	}

}
