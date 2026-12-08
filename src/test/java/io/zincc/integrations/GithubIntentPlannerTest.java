package io.zincc.integrations;

import org.junit.jupiter.api.Test;
import io.zincc.model.ModelOutput;
import static org.assertj.core.api.Assertions.*;

class GithubIntentPlannerTest {

	@Test
	void onlyClearReadsBypassTheModel() {
		for (String question : new String[] { "issuess", "show my open issue", "Please list our open issues!" })
			assertThat(GithubReads.action(question, false)).isEqualTo("list");
		assertThat(GithubReads.action("only mine?", true)).isEqualTo("assigned");
		assertThat(GithubReads.action("only mine?", false)).isEmpty();
		assertThat(GithubReads.action("anything assigned to me?", false)).isEqualTo("assigned");
		for (String other : new String[] { "explain issues", "close issues", "issues in other/repo",
				"issues and emails" })
			assertThat(GithubReads.action(other, true)).isEmpty();
		assertThat(GithubReads.handle("issues assigned to @dev-user")).isEqualTo("dev-user");
		assertThat(GithubReads.handle("issues assigned to me, mentioned @other")).isEmpty();
		assertThat(GithubReads.handle("issues assigned to @none")).isEmpty();
	}

	@Test
	void acceptsOneDecisionAndRejectsUntrustedAuthorityAndExtraProse() {
		String list = "{\"action\":\"list\",\"title\":\"\",\"body\":\"\"}";
		assertThat(GithubIntentPlanner.parse(ModelOutput.textObject("```json\n" + list + "\n```", 16000)).action())
			.isEqualTo("list");
		for (String invalid : new String[] { list + " {}", list.replace("\"list\"", "\"approve\""),
				list.replace("\"body\":", "\"repo\":\"other\",\"body\":"),
				list.replace("\"title\":", "\"action\":\"draft\",\"title\":"), list.replace("\"list\"", "\"draft\""),
				"I created an issue." }) {
			assertThatThrownBy(() -> GithubIntentPlanner.parse(ModelOutput.textObject(invalid, 16000))).isInstanceOfAny(
					io.zincc.model.ModelGateway.GatewayException.class,
					org.springframework.web.server.ResponseStatusException.class);
		}
	}

}
