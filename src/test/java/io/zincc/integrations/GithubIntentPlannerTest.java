package io.zincc.integrations;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class GithubIntentPlannerTest {

	@Test
	void acceptsOneDecisionAndRejectsUntrustedAuthorityAndExtraProse() {
		String list = "{\"action\":\"list\",\"title\":\"\",\"body\":\"\"}";
		assertThat(GithubIntentPlanner.parse("```json\n" + list + "\n```").action()).isEqualTo("list");
		for (String invalid : new String[] { list + " {}", list.replace("\"list\"", "\"approve\""),
				list.replace("\"body\":", "\"repo\":\"other\",\"body\":"),
				list.replace("\"title\":", "\"action\":\"draft\",\"title\":"), list.replace("\"list\"", "\"draft\""),
				"I created an issue." }) {
			assertThatThrownBy(() -> GithubIntentPlanner.parse(invalid)).hasMessageContaining("502");
		}
	}

}
