package io.zincc.integrations;

import org.junit.jupiter.api.Test;
import io.zincc.model.ModelOutput;
import static org.assertj.core.api.Assertions.*;

class GithubIntentPlannerTest {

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
