package io.zincc.knowledge;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class StudioImagesTest {

	@Test
	void generatesEditsAndCancelsOnlyTheOwnersLocalRequest() throws Exception {
		var source = new StudioSource("Fixture", "", "", "#336699", "#ffffff", "", 1, List.of());
		String png = Base64.getEncoder().encodeToString(StudioAnimation.render(source, () -> true));
		var path = new AtomicReference<String>();
		var body = new AtomicReference<String>();
		var entered = new CountDownLatch(1);
		var release = new CountDownLatch(1);
		var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/v1/images", exchange -> {
			try (exchange) {
				path.set(exchange.getRequestURI().getPath());
				body.set(new String(exchange.getRequestBody().readAllBytes(),
						java.nio.charset.StandardCharsets.ISO_8859_1));
				if (body.get().contains("pause")) {
					entered.countDown();
					try {
						release.await(5, TimeUnit.SECONDS);
					}
					catch (InterruptedException ex) {
						Thread.currentThread().interrupt();
					}
				}
				byte[] result = ("{\"data\":[{\"b64_json\":\"" + png + "\"}]}")
					.getBytes(java.nio.charset.StandardCharsets.UTF_8);
				exchange.getResponseHeaders().set("Content-Type", "application/json");
				exchange.sendResponseHeaders(200, result.length);
				exchange.getResponseBody().write(result);
			}
		});
		server.start();
		try {
			var images = new StudioImages("http://127.0.0.1:" + server.getAddress().getPort(), "test-image");
			var scope = new KnowledgeStore.Scope(UUID.randomUUID(), UUID.randomUUID());
			var key = new StudioImages.Key(scope, UUID.randomUUID());
			assertThat(images.run(key, new StudioImages.Input("sunrise", null)).block().png()).isEqualTo(png);
			assertThat(path.get()).endsWith("/generations");
			assertThat(images.run(key, new StudioImages.Input("make it blue", png)).block().operation())
				.isEqualTo("edit");
			assertThat(path.get()).endsWith("/edits");
			assertThat(body.get()).contains("source.png", "make it blue");
			var result = images.run(key, new StudioImages.Input("pause", null)).toFuture();
			assertThat(entered.await(4, TimeUnit.SECONDS)).isTrue();
			images.cancel(new StudioImages.Key(scope, UUID.randomUUID()));
			assertThat(result).isNotDone();
			images.cancel(key);
			assertThatThrownBy(() -> result.get(5, TimeUnit.SECONDS)).hasRootCauseMessage("409 CONFLICT \"Cancelled\"");
			assertThatThrownBy(() -> StudioImages.png("bogus")).hasMessageContaining("400");
		}
		finally {
			release.countDown();
			server.stop(0);
		}
	}

}
