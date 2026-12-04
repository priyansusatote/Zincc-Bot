package io.zincc.model;

import java.time.Duration;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import io.micrometer.core.instrument.MeterRegistry;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import tools.jackson.databind.JsonNode;

/** Explicit route selection. Each subscription performs one generation. */
public final class ModelGateway {

	public enum Capability {

		TEXT, JSON_OBJECT, TEXT_STREAM

	}

	public enum FieldType {

		STRING, NUMBER, BOOLEAN

	}

	public enum Failure {

		UNKNOWN_ROUTE, UNSUPPORTED, INVALID_REQUEST, INVALID_OUTPUT, TIMEOUT, PROVIDER_ERROR, RATE_LIMITED, OUTPUT_LIMIT

	}

	public record Route(String id, String provider, String model, Set<Capability> capabilities, int outputTokenLimit) {
		public Route {
			capabilities = Set.copyOf(capabilities);
		}
	}

	public record Exchange(String question, String answer) {
	}

	public record Input(List<Exchange> history, String question) {
		public Input {
			history = List.copyOf(history);
		}
	}

	public record Usage(Integer inputTokens, Integer outputTokens) {
		public Usage {
			if (inputTokens != null && inputTokens < 0)
				inputTokens = null;
			if (outputTokens != null && outputTokens < 0)
				outputTokens = null;
		}
	}

	public record Result(Route route, String text, Usage usage, String finishReason) {
	}

	public record ObjectResult(Route route, JsonNode object, Usage usage) {
	}

	public sealed interface Event permits Delta, Finished {

	}

	public record Delta(String text) implements Event {
	}

	public record Finished(Route route, Usage usage, String finishReason) implements Event {
	}

	public static final class GatewayException extends RuntimeException {

		private final Failure failure;

		private final Usage usage;

		GatewayException(Failure failure) {
			this(failure, null);
		}

		private GatewayException(Failure failure, Usage usage) {
			super(failure.name());
			this.failure = failure;
			this.usage = usage;
		}

		public Usage usage() {
			return usage;
		}

		public Failure failure() {
			return this.failure;
		}

	}

	interface Port {

		Route route();

		Part call(Input prompt, String instructions);

		Flux<Part> stream(Input prompt);

	}

	record Part(String text, Usage usage, String finishReason) {
	}

	private static final int MAX_CHARACTERS = 131072;

	private final Map<String, Port> ports;

	private final MeterRegistry meters;

	private final Duration deadline;

	private Map<String, List<String>> preferences = Map.of();

	void configurePresets(Map<String, List<String>> preferences) {
		this.preferences = Map.copyOf(preferences);
	}

	public Map<String, String> selections(Capability capability) {
		var selected = new java.util.TreeMap<String, String>();
		this.preferences.forEach((preset, ids) -> ids.stream()
			.map(this.ports::get)
			.filter(java.util.Objects::nonNull)
			.map(Port::route)
			.filter(r -> r.capabilities().contains(capability))
			.findFirst()
			.ifPresent(r -> selected.put(preset, r.id())));
		return selected;
	}

	ModelGateway(Collection<Port> ports, MeterRegistry meters, Duration deadline) {
		this.ports = ports.stream().collect(Collectors.toUnmodifiableMap(p -> p.route().id(), Function.identity()));
		this.meters = meters;
		this.deadline = deadline;
	}

	public List<Route> routes() {
		return this.ports.values().stream().map(Port::route).sorted(java.util.Comparator.comparing(Route::id)).toList();
	}

	public Mono<Result> text(String routeId, String prompt) {
		return answer(routeId, new Input(List.of(), prompt));
	}

	public Mono<Result> answer(String routeId, Input prompt) {
		return complete(routeId, prompt, Capability.TEXT, Map.of(), Function.identity());
	}

	/** Validate an object and its required top-level fields before exposing it. */
	public Mono<Result> jsonObject(String routeId, String prompt, Map<String, FieldType> fields) {
		if (!validFields(fields)) {
			return Mono.error(new GatewayException(Failure.INVALID_REQUEST));
		}
		var required = Map.copyOf(fields);
		return complete(routeId, new Input(List.of(), prompt), Capability.JSON_OBJECT, required, result -> {
			validate(ModelOutput.nativeObject(result.text()), required);
			return result;
		});
	}

	/** Read a user-reviewable proposal from one explicitly selected route. */
	public Mono<ObjectResult> draftObject(String id, String prompt, Map<String, FieldType> fields, int limit) {
		if (id == null || !validFields(fields) || limit < 1 || limit > MAX_CHARACTERS)
			return Mono.error(new GatewayException(Failure.INVALID_REQUEST));
		Port port = this.ports.get(id);
		if (port == null)
			return Mono.error(new GatewayException(Failure.UNKNOWN_ROUTE));
		var capability = port.route().capabilities().contains(Capability.JSON_OBJECT) ? Capability.JSON_OBJECT
				: Capability.TEXT;
		var required = Map.copyOf(fields);
		return complete(id, new Input(List.of(), prompt), capability, required, result -> {
			var object = ModelOutput.textObject(result.text(), limit);
			validate(object, required);
			return new ObjectResult(result.route(), object, result.usage());
		});
	}

	private static boolean validFields(Map<String, FieldType> fields) {
		return fields != null && fields.size() <= 64
				&& fields.keySet().stream().allMatch(k -> k != null && k.matches("[A-Za-z_][A-Za-z_0-9]{0,63}"))
				&& fields.values().stream().noneMatch(java.util.Objects::isNull);
	}

	private <T> Mono<T> complete(String id, Input prompt, Capability capability, Map<String, FieldType> fields,
			Function<Result, T> decode) {
		return Mono.defer(() -> {
			Port port = require(id, prompt, capability);
			String instructions = capability == Capability.JSON_OBJECT
					? "Return exactly one JSON object. Required field types: " + new java.util.TreeMap<>(fields) : null;
			return Mono.fromCallable(() -> port.call(prompt, instructions))
				.subscribeOn(Schedulers.boundedElastic())
				.timeout(this.deadline)
				.map(part -> {
					recordUsage(port.route(), part.usage());
					try {
						requireComplete(part.finishReason());
						if (part.text().isBlank() || part.text().length() > MAX_CHARACTERS)
							throw invalidOutput();
						return decode.apply(new Result(port.route(), part.text(), part.usage(), part.finishReason()));
					}
					catch (GatewayException ex) {
						throw new GatewayException(ex.failure(), part.usage());
					}
				});
		}).onErrorMap(ModelGateway::normalize);
	}

	public Flux<Event> streamText(String id, String prompt) {
		return streamAnswer(id, new Input(List.of(), prompt));
	}

	public Flux<Event> streamAnswer(String id, Input prompt) {
		return Flux.defer(() -> {
			Port port = require(id, prompt, Capability.TEXT_STREAM);
			var state = new StreamState();
			long expiresAt = System.nanoTime() + this.deadline.toNanos();
			return port.stream(prompt).<Event>handle((part, sink) -> {
				state.accept(part);
				if (!part.text().isEmpty())
					sink.next(new Delta(part.text()));
			}).concatWith(Mono.fromCallable(() -> {
				recordUsage(port.route(), state.usage);
				requireComplete(state.reason);
				if (!state.hasContent)
					throw invalidOutput();
				return new Finished(port.route(), state.usage, state.reason);
			}))
				.timeout(Mono.delay(this.deadline),
						event -> Mono.delay(Duration.ofNanos(Math.max(0, expiresAt - System.nanoTime()))))
				.onErrorMap(error -> new GatewayException(normalize(error).failure(), state.usage));
		}).onErrorMap(ModelGateway::normalize);
	}

	private Port require(String id, Input prompt, Capability capability) {
		if (id == null || prompt == null || prompt.question() == null || prompt.question().isBlank()
				|| prompt.question().length() + prompt.history()
					.stream()
					.mapToLong(e -> (long) e.question().length() + e.answer().length())
					.sum() > MAX_CHARACTERS)
			throw new GatewayException(Failure.INVALID_REQUEST);
		Port port = this.ports.get(id);
		if (port == null)
			throw new GatewayException(Failure.UNKNOWN_ROUTE);
		if (!port.route().capabilities().contains(capability))
			throw new GatewayException(Failure.UNSUPPORTED);
		return port;
	}

	private static void validate(JsonNode object, Map<String, FieldType> fields) {
		fields.forEach((name, type) -> {
			JsonNode value = object.path(name);
			boolean valid = switch (type) {
				case STRING -> value.isString();
				case NUMBER -> value.isNumber();
				case BOOLEAN -> value.isBoolean();
			};
			if (!valid)
				throw invalidOutput();
		});
	}

	private static void requireComplete(String reason) {
		if ("length".equalsIgnoreCase(reason) || "max_tokens".equalsIgnoreCase(reason))
			throw new GatewayException(Failure.OUTPUT_LIMIT);
		if (reason == null
				|| !Set.of("stop", "end_turn", "stop_sequence").contains(reason.toLowerCase(java.util.Locale.ROOT)))
			throw invalidOutput();
	}

	private static GatewayException invalidOutput() {
		return new GatewayException(Failure.INVALID_OUTPUT);
	}

	private static GatewayException normalize(Throwable error) {
		if (error instanceof GatewayException gatewayError)
			return gatewayError;
		for (Throwable cause = error; cause != null; cause = cause.getCause()) {
			if (cause instanceof com.openai.errors.RateLimitException
					|| cause instanceof org.springframework.web.client.RestClientResponseException response
							&& response.getStatusCode().value() == 429)
				return new GatewayException(Failure.RATE_LIMITED);
			if (cause instanceof java.util.concurrent.TimeoutException
					|| cause instanceof java.net.http.HttpTimeoutException
					|| cause instanceof java.net.SocketTimeoutException)
				return new GatewayException(Failure.TIMEOUT);
		}
		return new GatewayException(Failure.PROVIDER_ERROR);
	}

	private void recordUsage(Route route, Usage usage) {
		if (usage == null)
			return;
		if (usage.inputTokens() != null)
			this.meters.counter("zincc.model.tokens", "route", route.id(), "direction", "input")
				.increment(usage.inputTokens());
		if (usage.outputTokens() != null)
			this.meters.counter("zincc.model.tokens", "route", route.id(), "direction", "output")
				.increment(usage.outputTokens());
	}

	private static final class StreamState {

		private int characters;

		private boolean hasContent;

		private String reason;

		private Usage usage;

		void accept(Part part) {
			if (part.text().length() > MAX_CHARACTERS - this.characters)
				throw invalidOutput();
			this.characters += part.text().length();
			this.hasContent |= !part.text().isBlank();
			if (part.finishReason() != null && !part.finishReason().isBlank())
				this.reason = part.finishReason();
			if (part.usage() != null)
				this.usage = part.usage();
		}

	}

}
