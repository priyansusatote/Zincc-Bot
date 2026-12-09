package io.zincc.integrations;

import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class MorningAgentTest {

	@Test
	void suggestionsCannotInventSourcesOrActions() {
		var source = new MorningAgent.Item("gmail", "Inbox", "Request due today", "", false);
		var sources = List.of(source);
		String suggestion = """
				{"index":0,"urgent":true,"reason":"Due today","draft":"Can you confirm the time?"}
				""".strip();
		String valid = "{\"items\":[" + suggestion + "]}";
		assertThat(MorningAgent.parse(sources, valid)).singleElement()
			.satisfies(s -> assertThat(s.item()).isSameAs(source));
		for (var bad : List.of(valid.replace(":0", ":1"), valid.replace(":0", ":0.5"), valid.replace(":true", ":1"),
				valid.replace("\"draft\"", "\"send\":true,\"draft\""),
				valid.replace(suggestion, suggestion + "," + suggestion)))
			assertThatThrownBy(() -> MorningAgent.parse(sources, bad)).isInstanceOf(IllegalArgumentException.class);
	}

}
