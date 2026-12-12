package io.zincc.conversation;

import java.util.List;
import java.util.UUID;
import java.util.Set;
import io.zincc.model.ModelGateway;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class ConversationApiTest {

	private ConversationStore.Turn turn(String state, String assistance) {
		return new ConversationStore.Turn(UUID.randomUUID(), "demo", "question", "answer", state, null, assistance, "");
	}

	@Test
	void streamingIsSpecificToTheRouteEvenWhenTheProviderIsShared() {
		var basic = new ModelGateway.Route("one", "service", "model", Set.of(ModelGateway.Capability.TEXT), 512);
		var live = new ModelGateway.Route("two", "service", "model",
				Set.of(ModelGateway.Capability.TEXT, ModelGateway.Capability.TEXT_STREAM), 512);
		assertThat(ConversationApi.streamingRoutes(List.of(basic, live))).containsExactly("two");
		assertThat(ConversationApi.streamingRoutes(List.of())).isEmpty();
	}

	@Test
	void anInterruptedOrUnrelatedTurnBreaksContinuity() {
		var weather = turn("completed", "weather");
		assertThat(ConversationApi.previousAssistance(List.of())).isNull();
		assertThat(ConversationApi.previousAssistance(List.of(weather))).isEqualTo("weather");
		assertThat(ConversationApi.previousAssistance(List.of(weather, turn("completed", null)))).isNull();
		assertThat(ConversationApi.previousAssistance(List.of(weather, turn("interrupted", "weather")))).isNull();
	}

}
