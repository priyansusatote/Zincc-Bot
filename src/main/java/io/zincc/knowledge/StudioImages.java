package io.zincc.knowledge;

import java.net.URI;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import tools.jackson.databind.JsonNode;

/** Operator-configured loopback Images API. No provider fallback or URL dereferencing. */
@Component
@Profile("knowledge")
class StudioImages {

	record Capability(boolean enabled, String model) {
	}

	record Key(KnowledgeStore.Scope scope, UUID attempt) {
	}

	record Input(String prompt, String png) {
	}

	record Output(String png, String model, String operation, String cost, String rights) {
	}

	private final String model;

	private final WebClient http;

	private final ConcurrentHashMap<Key, Sinks.Empty<Void>> active = new ConcurrentHashMap<>();

	private final Semaphore slots = new Semaphore(2);

	StudioImages(@Value("${zincc.studio.image-origin:}") String origin,
			@Value("${zincc.studio.image-model:}") String model) {
		this.model = model;
		if (origin.isBlank() || model.isBlank()) {
			http = null;
			return;
		}
		var uri = URI.create(origin);
		if (!"http".equals(uri.getScheme()) || !"127.0.0.1".equals(uri.getHost()) || uri.getPort() < 1
				|| !uri.getPath().isEmpty() || uri.getUserInfo() != null || uri.getQuery() != null
				|| uri.getFragment() != null)
			throw new IllegalArgumentException("Image origin must be a loopback HTTP origin with port");
		http = WebClient.builder()
			.baseUrl(origin + "/v1/images")
			.clientConnector(new org.springframework.http.client.reactive.JdkClientHttpConnector(
					java.net.http.HttpClient.newBuilder()
						.followRedirects(java.net.http.HttpClient.Redirect.NEVER)
						.build()))
			.codecs(c -> c.defaultCodecs().maxInMemorySize(8 * 1024 * 1024))
			.build();
	}

	Capability capability() {
		return new Capability(http != null, model);
	}

	void cancel(Key key) {
		var signal = active.get(key);
		if (signal != null)
			signal.tryEmitEmpty();
	}

	Mono<Output> run(Key key, Input input) {
		if (http == null)
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Local image model unavailable");
		if (input.prompt() == null || input.prompt().isBlank() || input.prompt().length() > 3000)
			throw KnowledgeStore.bad("Describe the image or edit");
		boolean edit = input.png() != null && !input.png().isEmpty();
		WebClient.RequestHeadersSpec<?> request;
		if (edit) {
			var form = new MultipartBodyBuilder();
			form.part("model", model);
			form.part("prompt", input.prompt());
			form.part("image", png(input.png())).filename("source.png").contentType(MediaType.IMAGE_PNG);
			request = http.post().uri("/edits").body(BodyInserters.fromMultipartData(form.build()));
		}
		else
			request = http.post()
				.uri("/generations")
				.contentType(MediaType.APPLICATION_JSON)
				.bodyValue(Map.of("model", model, "prompt", input.prompt(), "n", 1));
		return Mono.defer(() -> {
			if (!slots.tryAcquire())
				return Mono.error(new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS));
			var stop = Sinks.<Void>empty();
			if (active.putIfAbsent(key, stop) != null) {
				slots.release();
				return Mono.error(new ResponseStatusException(HttpStatus.CONFLICT));
			}
			return request.retrieve().bodyToMono(JsonNode.class).timeout(Duration.ofSeconds(90)).map(data -> {
				String result = data.path("data").path(0).path("b64_json").asString("");
				png(result);
				return new Output(result, model, edit ? "edit" : "generate", "Local service; compute cost unmeasured",
						"Review input rights and generated output before sharing.");
			})
				.switchIfEmpty(Mono.error(new IllegalArgumentException()))
				.onErrorMap(e -> new ResponseStatusException(HttpStatus.BAD_GATEWAY,
						"Image service returned no usable PNG"))
				.takeUntilOther(stop.asMono())
				.switchIfEmpty(Mono.error(new ResponseStatusException(HttpStatus.CONFLICT, "Cancelled")))
				.doFinally(ignored -> {
					active.remove(key, stop);
					slots.release();
				});
		});
	}

	static byte[] png(String encoded) {
		if (encoded == null || encoded.length() > 6_000_000)
			throw KnowledgeStore.bad("Image exceeds limit");
		try {
			byte[] data = Base64.getDecoder().decode(encoded);
			var in = ByteBuffer.wrap(data);
			if (in.getLong() != 0x89504e470d0a1a0aL || in.getInt() != 13 || in.getInt() != 0x49484452)
				throw new IllegalArgumentException();
			int w = in.getInt(), h = in.getInt();
			if (w <= 0 || h <= 0 || w > 4096 || h > 4096 || (long) w * h > 12_000_000)
				throw new IllegalArgumentException();
			in.position(8);
			boolean pixels = false;
			while (in.remaining() >= 12) {
				int n = in.getInt(), pos = in.position(), type = in.getInt();
				if (n < 0 || n > in.remaining() - 4)
					throw new IllegalArgumentException();
				in.position(in.position() + n);
				var crc = new java.util.zip.CRC32();
				crc.update(data, pos, n + 4);
				if ((int) crc.getValue() != in.getInt())
					throw new IllegalArgumentException();
				if (type == 0x49444154 && n > 0)
					pixels = true;
				if (type == 0x49454e44 && n == 0 && !in.hasRemaining() && pixels)
					return data;
			}
		}
		catch (IllegalArgumentException | java.nio.BufferUnderflowException ignored) {
			/* Report only format errors. */}
		throw KnowledgeStore.bad("Provide a valid bounded PNG");
	}

}
