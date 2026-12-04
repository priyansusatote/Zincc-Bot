package io.zincc.knowledge;

import io.zincc.identity.SessionPrincipal;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.*;
import java.util.*;
import java.util.zip.ZipInputStream;
import java.util.zip.InflaterInputStream;
import javax.xml.parsers.DocumentBuilderFactory;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class StudioTest {

	@Test
	void targetedCorrectionsCannotReplaceOtherDesignFields() {
		var s = source("Original");
		var target = StudioEditTarget.resolve("title", s);
		var json = new JsonMapper();
		assertThat(target.merge(s, json.readTree("{\"value\":\"Morning study\"}"), json))
			.isEqualTo(source("Morning study"));
		assertThatThrownBy(() -> target.merge(s, json.readTree("{\"value\":\"Morning\",\"layers\":[]}"), json))
			.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> StudioEditTarget.resolve("layer-40", s)).hasMessageContaining("400");
	}

	private StudioSource source(String title) {
		return new StudioSource(title, "Private copy\nA second paragraph", "Test", "#e58e61", "#182939", "Author & Co",
				1, List.of(new StudioSource.Layer("circle", "#ffaa88", 10, 30, 75, 50, 20, 3)));
	}

	@Test
	void filesHaveReadableFramesEditableTextAndEscapedMarkup() throws Exception {
		var s = source("<script>alert(1)</script>");
		assertThat(StudioApi.document(s)).contains("&lt;script&gt;", "default-src 'none'").doesNotContain(s.title());
		for (boolean slide : List.of(false, true)) {
			var parts = new HashMap<String, String>();
			try (var zip = new ZipInputStream(new ByteArrayInputStream(StudioOffice.render(s, slide)))) {
				for (var entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
					var bytes = zip.readAllBytes();
					if (entry.getName().endsWith(".xml") || entry.getName().endsWith(".rels")) {
						var dom = DocumentBuilderFactory.newInstance();
						dom.setNamespaceAware(true);
						parts.put(entry.getName(),
								dom.newDocumentBuilder()
									.parse(new ByteArrayInputStream(bytes))
									.getDocumentElement()
									.getTextContent());
					}
				}
			}
			assertThat(parts.get(slide ? "content.xml" : "word/document.xml")).contains(s.title(), "A second paragraph",
					"Author & Co");
		}
		var bytes = StudioAnimation.render(s, () -> true);
		try (var input = new DataInputStream(new ByteArrayInputStream(bytes))) {
			assertThat(input.readLong()).isEqualTo(0x89504e470d0a1a0aL);
			var frames = new ArrayList<byte[]>();
			while (input.available() > 0) {
				int size = input.readInt();
				String kind = new String(input.readNBytes(4), java.nio.charset.StandardCharsets.US_ASCII);
				byte[] data = input.readNBytes(size);
				input.readInt();
				if (kind.equals("IDAT") || kind.equals("fdAT")) {
					int skip = kind.equals("IDAT") ? 0 : 4;
					try (var inflater = new InflaterInputStream(new ByteArrayInputStream(data, skip, size - skip))) {
						frames.add(inflater.readAllBytes());
					}
				}
			}
			assertThat(frames).hasSize(10);
			assertThat(frames.getFirst()).hasSize(321 * 180);
			assertThat(frames.getFirst()[321 * 54 + 33]).isEqualTo((byte) 1);
			assertThat(frames.getLast()[321 * 54 + 33]).isEqualTo((byte) 0);
		}
		assertThatThrownBy(() -> StudioAnimation.render(s, () -> false))
			.isInstanceOf(java.util.concurrent.CancellationException.class);
	}

	@Test
	void revisionsSharingAndRenderFencesAreMemberScoped() throws Exception {
		try (var pg = EmbeddedPostgres.builder().setServerConfig("listen_addresses", "127.0.0.1").start()) {
			var admin = new JdbcTemplate(pg.getPostgresDatabase());
			admin.execute("CREATE ROLE zincc_reader NOLOGIN");
			admin.execute("CREATE ROLE pilot LOGIN IN ROLE zincc_reader");
			Flyway.configure().dataSource(pg.getPostgresDatabase()).defaultSchema("zincc").load().migrate();
			var w = UUID.randomUUID();
			var org = UUID.randomUUID();
			var a = UUID.randomUUID();
			var b = UUID.randomUUID();
			var p = UUID.randomUUID();
			admin.update("INSERT INTO zincc.organization VALUES(?)", org);
			admin.update("INSERT INTO zincc.workspace VALUES(?,?,'studio')", w, org);
			admin.update("INSERT INTO zincc.principal VALUES(?),(?)", a, b);
			admin.update("INSERT INTO zincc.workspace_membership VALUES(?,?,'owner'),(?,?,'member')", w, a, w, b);
			var ds = pg.getDatabase("pilot", "postgres");
			var mapper = new JsonMapper();
			var store = new KnowledgeStore(ds, mapper);
			var queue = new StudioQueue(store, ds, mapper);
			var principals = mock(SessionPrincipal.class);
			var api = new StudioApi(store, principals, ds, null, queue);
			when(principals.resolve(null)).thenReturn(Optional.of(a));
			var first = new StudioApi.Edit(0, source("Original"), null);
			assertThat(api.save(null, w, p, first).revision()).isEqualTo(1);
			assertThat(api.save(null, w, p, first).revision()).isEqualTo(1);
			assertThatThrownBy(() -> api.save(null, w, p, new StudioApi.Edit(0, source("Stale"), null)))
				.hasMessageContaining("409");
			assertThatThrownBy(() -> api.publish(null, w, p, 1)).hasMessageContaining("409");
			api.approve(null, w, p, 1);
			var release = api.publish(null, w, p, 1);
			assertThat(api.publish(null, w, p, 1)).isEqualTo(release);
			api.save(null, w, p, new StudioApi.Edit(1, source("Corrected"), null));
			when(principals.resolve(null)).thenReturn(Optional.of(b));
			assertThat(api.list(null, w)).isEmpty();
			assertThatThrownBy(() -> api.source(null, w, p, 1)).hasMessageContaining("404");
			assertThat(api.page(null, w, release.id()).getBody()).contains("Original").doesNotContain("Corrected");
			api.withdraw(null, w, release.id());
			assertThat(api.page(null, w, release.id()).getStatusCode().value()).isEqualTo(200);
			when(principals.resolve(null)).thenReturn(Optional.of(a));
			api.withdraw(null, w, release.id());
			assertThatThrownBy(() -> api.page(null, w, release.id())).hasMessageContaining("404");
			var old = UUID.randomUUID();
			var current = UUID.randomUUID();
			var scope = new KnowledgeStore.Scope(w, a);
			admin.update("INSERT INTO zincc.studio_render VALUES(?,?,?,?,?,?,'queued',NULL)", w, a, p, 2,
					StudioAnimation.PROFILE, current);
			queue.encode(new StudioQueue.Job(w, a, p, 2, old));
			assertThat(queue.status(scope, p, 2).state()).isEqualTo("queued");
			queue.cancel(scope, p, 2, old);
			queue.encode(new StudioQueue.Job(w, a, p, 2, current));
			assertThat(queue.bytes(scope, p, 2)).isNotEmpty();
			queue.encode(new StudioQueue.Job(w, a, p, 2, current));
			assertThat(queue.status(scope, p, 2).state()).isEqualTo("complete");
		}
	}

}
