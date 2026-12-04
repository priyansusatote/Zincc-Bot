package io.zincc.model;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import reactor.core.publisher.Flux;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ModelGatewayTest {

	@org.junit.jupiter.api.TestFactory
	java.util.stream.Stream<org.junit.jupiter.api.DynamicTest> frozenStructuredOutputCases() throws Exception {
		return io.zincc.eval.FrozenCases.releaseCases("structured")
			.map(row -> org.junit.jupiter.api.DynamicTest.dynamicTest(row.path("id").asString(), () -> {
				String output = row.path("output").asString();
				var gateway = gateway(Set.of(ModelGateway.Capability.JSON_OBJECT), output, Duration.ofSeconds(2));
				var request = gateway.jsonObject("test", "Extract field",
						Map.of("field", ModelGateway.FieldType.valueOf(row.path("type").asString())));
				if (row.path("valid").asBoolean())
					assertThat(request.block().text()).isEqualTo(output);
				else
					assertFailure(request::block, ModelGateway.Failure.INVALID_OUTPUT);
			}));
	}

	private final AtomicInteger calls = new AtomicInteger();

	private final AtomicBoolean cancelled = new AtomicBoolean();

	private ModelGateway gateway(Set<ModelGateway.Capability> capabilities, String output, Duration timeout) {
		var port = new ModelGateway.Port() {
			public ModelGateway.Route route() {
				return new ModelGateway.Route("test", "fixture", "v1", capabilities, 64);
			}

			public ModelGateway.Part call(ModelGateway.Input prompt, String instructions) {
				calls.incrementAndGet();
				return new ModelGateway.Part(output, null, "stop");
			}

			public Flux<ModelGateway.Part> stream(ModelGateway.Input prompt) {
				calls.incrementAndGet();
				return Flux.<ModelGateway.Part>never().doOnCancel(() -> cancelled.set(true));
			}
		};
		return new ModelGateway(List.of(port), new SimpleMeterRegistry(), timeout);
	}

	@Test
	void draftAcceptsFencesOnBothRoutesAndMakesOneCallPerRequest() {
		var fields = Map.of("count", ModelGateway.FieldType.NUMBER);
		for (var capability : List.of(ModelGateway.Capability.TEXT, ModelGateway.Capability.JSON_OBJECT)) {
			var gateway = gateway(Set.of(capability), "```JSON\r\n{\"count\":2}\r\n```", Duration.ofSeconds(2));
			assertThat(gateway.draftObject("test", "Extract count", fields, 80).block().object().path("count").asInt())
				.isEqualTo(2);
			assertFailure(() -> gateway
				.draftObject("test", "Extract count", Map.of("count", ModelGateway.FieldType.STRING), 80)
				.block(), ModelGateway.Failure.INVALID_OUTPUT);
		}
		assertThat(calls.get()).isEqualTo(4);
	}

	@Test
	void rejectsUnknownRouteAndUnsupportedCapabilityBeforeDispatch() {
		var gateway = gateway(Set.of(ModelGateway.Capability.TEXT), "hi", Duration.ofSeconds(1));
		assertFailure(() -> gateway.text("unknown", "hello").block(), ModelGateway.Failure.UNKNOWN_ROUTE);
		assertFailure(() -> gateway.jsonObject("test", "hello", Map.of()).block(), ModelGateway.Failure.UNSUPPORTED);
		assertThat(this.calls.get()).isZero();
		assertThat(gateway.text("test", "hello").block().usage()).isNull();
	}

	@ParameterizedTest
	@ValueSource(strings = { "not json", "[]", "{}", "{\"ok\":1}", "{\"ok\":true} {}", "{\"ok\":true,\"ok\":false}" })
	void rejectsInvalidOrAmbiguousStructuredOutput(String output) {
		var gateway = gateway(Set.of(ModelGateway.Capability.JSON_OBJECT), output, Duration.ofSeconds(1));
		assertFailure(() -> gateway.jsonObject("test", "Is this valid?", Map.of("ok", ModelGateway.FieldType.BOOLEAN))
			.block(), ModelGateway.Failure.INVALID_OUTPUT);
	}

	@Test
	void streamingDeadlineAndCallerCancellationReleaseTheSubscription() {
		var gateway = gateway(Set.of(ModelGateway.Capability.TEXT_STREAM), "", Duration.ofMillis(150));
		assertFailure(() -> gateway.streamText("test", "hello").collectList().block(), ModelGateway.Failure.TIMEOUT);
		assertThat(this.cancelled.get()).isTrue();
		this.cancelled.set(false);
		var subscription = gateway.streamText("test", "hello").subscribe();
		subscription.dispose();
		assertThat(this.cancelled.get()).isTrue();
	}

	private static void assertFailure(org.assertj.core.api.ThrowableAssert.ThrowingCallable action,
			ModelGateway.Failure reason) {
		assertThatThrownBy(action).isInstanceOfSatisfying(ModelGateway.GatewayException.class,
				error -> assertThat(error.failure()).isEqualTo(reason));
	}

}
