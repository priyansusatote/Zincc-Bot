package io.zincc.model;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import static org.assertj.core.api.Assertions.*;

class ModelOutputTest {

	@Test
	void acceptsOneFencedObjectAndPreservesItsStrings() {
		String body = "{\"value\":\"  résumé } ``` \\n \"}";
		for (String label : new String[] { "JSON", "json", "" }) {
			String reply = "  ```" + label + "\r\n" + body + "\r\n```  ";
			assertThat(ModelOutput.textObject(reply, reply.length())).isEqualTo(ModelOutput.nativeObject(body));
			assertThatThrownBy(() -> ModelOutput.nativeObject(reply)).hasMessage("INVALID_OUTPUT");
			assertThatThrownBy(() -> ModelOutput.textObject(reply, reply.length() - 1)).hasMessage("INVALID_OUTPUT");
		}
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "null", "[]", "{} {}", "Here: {}", "```js\n{}\n```", "```json\n{}",
			"```json\n{}\n```\nmore", "{\"nested\":{\"a\":1,\"a\":2}}", "```\n{}\n```\n```\n{}\n```" })
	void rejectsAmbiguousAndMalformedReplies(String reply) {
		assertThatThrownBy(() -> ModelOutput.textObject(reply, 1000)).hasMessage("INVALID_OUTPUT");
	}

}
