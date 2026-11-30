package io.zincc.knowledge;

import io.zincc.identity.SessionPrincipal;
import io.zincc.model.ModelGateway;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import javax.sql.DataSource;
import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.HtmlUtils;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

@RestController
@Profile("oidc & knowledge")
@RequestMapping("/api/workspaces/{workspace}/studio")
class StudioApi {

	private final KnowledgeStore store;

	private final SessionPrincipal principals;

	private final JdbcTemplate db;

	private final ModelGateway models;

	private final StudioQueue renders;

	private final JsonMapper json = JsonMapper.builder()
		.enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS,
				DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
		.build();

	private final Semaphore slots = new Semaphore(3);

	StudioApi(KnowledgeStore store, SessionPrincipal principals, DataSource source, ModelGateway models,
			StudioQueue renders) {
		this.store = store;
		this.principals = principals;
		this.db = new JdbcTemplate(source);
		this.models = models;
		this.renders = renders;
	}

	@PostMapping("/{project}/{revision}/render")
	StudioQueue.Status render(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID project, @PathVariable int revision) {
		return renders.start(scope(user, workspace), project, revision);
	}

	@DeleteMapping("/{project}/{revision}/render/{attempt}")
	void cancelRender(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID project,
			@PathVariable int revision, @PathVariable UUID attempt) {
		renders.cancel(scope(user, workspace), project, revision, attempt);
	}

	@GetMapping("/{project}/{revision}/render")
	StudioQueue.Status renderStatus(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID project, @PathVariable int revision) {
		return renders.status(scope(user, workspace), project, revision);
	}

	@GetMapping("/{project}/{revision}/animation.apng")
	ResponseEntity<byte[]> animation(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID project, @PathVariable int revision) {
		return ResponseEntity.ok()
			.cacheControl(CacheControl.noStore())
			.contentType(MediaType.parseMediaType("image/apng"))
			.header("Content-Disposition", "attachment; filename=scene.apng")
			.body(renders.bytes(scope(user, workspace), project, revision));
	}

	record Entry(UUID project, int revision, String title) {
	}

	record Edit(int base, StudioSource source, UUID generation) {
	}

	record Brief(String route, String prompt, StudioSource current, String target) {
	}

	record Release(UUID id) {
	}

	record Sharing(boolean approved, UUID release) {
	}

	@GetMapping("/{project}/{revision}/sharing")
	Sharing sharing(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID project,
			@PathVariable int revision) {
		var s = scope(user, workspace);
		return store.scoped(s, () -> {
			read(project, revision);
			return new Sharing(approved(project, revision),
					db.query("SELECT id FROM zincc.studio_release WHERE project=? AND revision=? AND owner_id=?",
							(r, n) -> r.getObject(1, UUID.class), project, revision, s.principal())
						.stream()
						.findFirst()
						.orElse(null));
		});
	}

	private boolean approved(UUID project, int revision) {
		return Boolean.TRUE.equals(
				db.queryForObject("SELECT EXISTS(SELECT 1 FROM zincc.studio_approval WHERE project=? AND revision=?)",
						Boolean.class, project, revision));
	}

	@PostMapping("/{project}/{revision}/approve")
	void approve(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID project,
			@PathVariable int revision) {
		var s = scope(user, workspace);
		store.scoped(s, () -> {
			read(project, revision);
			return db.update(
					"INSERT INTO zincc.studio_approval(workspace_id,owner_id,project,revision) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
					workspace, s.principal(), project, revision);
		});
	}

	record Receipt(UUID id, String route, String provider, String model, ModelGateway.Usage usage, String cost,
			String rights) {
	}

	record Design(StudioSource source, Receipt receipt) {
	}

	private static final class DesignFailure extends RuntimeException {

		final HttpStatus status;

		DesignFailure(HttpStatus status, String message) {
			super(message);
			this.status = status;
		}

	}

	@ExceptionHandler(DesignFailure.class)
	ResponseEntity<java.util.Map<String, String>> designFailure(DesignFailure failure) {
		return ResponseEntity.status(failure.status)
			.cacheControl(CacheControl.noStore())
			.body(java.util.Map.of("detail", failure.getMessage()));
	}

	@GetMapping("/{project}/{revision}/receipt")
	ResponseEntity<Receipt> receipt(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID project, @PathVariable int revision) {
		return store.scoped(scope(user, workspace), () -> db.query(
				"SELECT g.receipt::text FROM zincc.studio_revision r JOIN zincc.studio_generation g ON (r.workspace_id,r.owner_id,r.generation)=(g.workspace_id,g.owner_id,g.id) WHERE r.project=? AND r.revision=?",
				(r, n) -> json.readValue(r.getString(1), Receipt.class), project, revision)
			.stream()
			.findFirst()
			.map(ResponseEntity::ok)
			.orElseGet(() -> ResponseEntity.noContent().build()));
	}

	private KnowledgeStore.Scope scope(OidcUser user, UUID workspace) {
		return new KnowledgeStore.Scope(workspace, principals.resolve(user).orElseThrow(KnowledgeStore::missing));
	}

	@GetMapping
	List<Entry> list(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace) {
		return store.scoped(scope(user, workspace), () -> db.query("""
				SELECT DISTINCT ON(project) project,revision,source->>'title' FROM zincc.studio_revision
				ORDER BY project,revision DESC
				""", (r, n) -> new Entry(r.getObject(1, UUID.class), r.getInt(2), r.getString(3))));
	}

	private StudioSource read(UUID project, int revision) {
		return db
			.query("SELECT source::text FROM zincc.studio_revision WHERE project=? AND revision=?",
					(r, n) -> json.readValue(r.getString(1), StudioSource.class), project, revision)
			.stream()
			.findFirst()
			.orElseThrow(KnowledgeStore::missing);
	}

	@GetMapping("/{project}/{revision}")
	StudioSource source(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID project, @PathVariable int revision) {
		return store.scoped(scope(user, workspace), () -> read(project, revision));
	}

	@PutMapping("/{project}")
	Entry save(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID project,
			@RequestBody Edit edit) {
		var scope = scope(user, workspace);
		if (edit.source() == null || edit.base() < 0 || edit.base() >= 256)
			throw KnowledgeStore.bad("Invalid base revision");
		return store.scoped(scope, () -> {
			db.queryForMap("SELECT pg_advisory_xact_lock(hashtextextended(?,71))", scope.toString());
			int current = db.queryForObject(
					"SELECT coalesce(max(revision),0) FROM zincc.studio_revision WHERE project=?", Integer.class,
					project);
			int revision = edit.base() + 1;
			if (current != edit.base()) {
				if (current == revision && read(project, current).equals(edit.source()) && Boolean.TRUE
					.equals(db.queryForObject(
							"SELECT generation IS NOT DISTINCT FROM ?::uuid FROM zincc.studio_revision WHERE project=? AND revision=?",
							Boolean.class, edit.generation(), project, current)))
					return new Entry(project, current, edit.source().title());
				throw new ResponseStatusException(HttpStatus.CONFLICT, "Reload changed revision");
			}
			if (current == 0 && db.queryForObject("SELECT count(*) FROM zincc.studio_revision WHERE revision=1",
					Integer.class) >= 64)
				throw new ResponseStatusException(HttpStatus.CONFLICT, "Studio project limit reached");
			if (edit.generation() != null && !Boolean.TRUE
				.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM zincc.studio_generation WHERE id=?)",
						Boolean.class, edit.generation())))
				throw KnowledgeStore.missing();
			db.update(
					"INSERT INTO zincc.studio_revision(workspace_id,owner_id,project,revision,source,generation) VALUES(?,?,?,?,?::jsonb,?)",
					workspace, scope.principal(), project, revision, json.writeValueAsString(edit.source()),
					edit.generation());
			return new Entry(project, revision, edit.source().title());
		});
	}

	@PostMapping("/generate")
	Design generate(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @RequestBody Brief brief) {
		var scope = scope(user, workspace);
		store.scoped(scope, () -> true);
		if (brief.prompt() == null || brief.prompt().isBlank() || brief.prompt().length() > 18000 || models.routes()
			.stream()
			.noneMatch(r -> r.id().equals(brief.route()) && r.capabilities().contains(ModelGateway.Capability.TEXT)))
			throw KnowledgeStore.bad("Choose a text route and enter a brief");
		if (!slots.tryAcquire())
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
		try {
			String instructions = """
					Design an original editorial brief and a small moving illustration for the user's request.
					Return one JSON object only, no Markdown. Required fields: title (1-100 chars), copy (up to
					1000 chars), brand (short label), accent and background (six-digit hex colors with #), credit
					(empty unless supplied), seconds (integer 1-20), layers (1-8 objects). Every layer has shape
					(circle, square or triangle), color (#rrggbb), x, y, endX, endY (integer percentages 0-100),
					size (integer 1-60), depth (integer 1-10). Make the text readable over the background.
					Honor the language of the brief. Never invent evidence or attribute external assets.
					Prefer 2-4 layers. Follow this exact field structure with new values matching the brief:
					{"title":"Dawn","copy":"A short caption.","brand":"","accent":"#ff9933","background":"#182939","credit":"","seconds":4,"layers":[{"shape":"circle","color":"#ff9933","x":40,"y":60,"endX":45,"endY":30,"size":20,"depth":6}]}
					User brief:
					""";
			var target = StudioEditTarget.resolve(brief.target(), brief.current());
			if (target != null)
				instructions = target.instructions(brief.current(), json);
			else if (brief.current() != null)
				instructions += "Current design: " + json.writeValueAsString(brief.current()) + "\nRequested change: ";
			boolean structured = models.routes()
				.stream()
				.anyMatch(r -> r.id().equals(brief.route())
						&& r.capabilities().contains(ModelGateway.Capability.JSON_OBJECT));
			var result = (structured
					? models.jsonObject(brief.route(), instructions + brief.prompt(),
							target == null ? java.util.Map.of("title", ModelGateway.FieldType.STRING, "seconds",
									ModelGateway.FieldType.NUMBER) : java.util.Map.of())
					: models.text(brief.route(), instructions + brief.prompt()))
				.block();
			String raw = result.text().strip();
			if (raw.startsWith("```json\n") && raw.endsWith("\n```"))
				raw = raw.substring(8, raw.length() - 4);
			var source = target == null ? json.readValue(raw, StudioSource.class)
					: target.merge(brief.current(), raw, json);
			if (source == null)
				throw new IllegalArgumentException();
			var receipt = new Receipt(UUID.randomUUID(), brief.route(), result.route().provider(),
					result.route().model(), result.usage(), "Provider billing unverified",
					"Review generated artwork and any supplied credits before publication.");
			return store.scoped(scope, () -> {
				db.update(
						"INSERT INTO zincc.studio_generation(workspace_id,owner_id,id,receipt) VALUES(?,?,?,?::jsonb)",
						workspace, scope.principal(), receipt.id(), json.writeValueAsString(receipt));
				return new Design(source, receipt);
			});
		}
		catch (ModelGateway.GatewayException e) {
			throw new DesignFailure(switch (e.failure()) {
				case RATE_LIMITED -> HttpStatus.TOO_MANY_REQUESTS;
				case TIMEOUT -> HttpStatus.GATEWAY_TIMEOUT;
				default -> HttpStatus.BAD_GATEWAY;
			}, "Design model returned " + e.failure().name() + ". Retry or choose another route.");
		}
		catch (tools.jackson.core.JacksonException | IllegalArgumentException e) {
			throw new DesignFailure(HttpStatus.BAD_GATEWAY,
					"The model output did not match the editable scene format. Retry or choose another route.");
		}
		finally {
			slots.release();
		}
	}

	static String document(StudioSource s) {
		return """
				<!doctype html><html lang="und"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
				<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
				<title>%s</title><style>*{box-sizing:border-box}body{margin:0;color:#191d23;background:#fafafa;font:18px/1.55 system-ui,sans-serif}
				main{max-width:48rem;margin:auto;padding:clamp(1.2rem,6vw,5rem);overflow-wrap:anywhere}
				header{border-top:8px solid %s;padding-top:1rem}h1{font:clamp(2.4rem,7vw,5rem)/1.03 Georgia,serif}
				p{white-space:pre-wrap}footer{font-size:.84rem;margin-top:3rem}@media print{main{max-width:none;padding:1cm}h1{break-after:avoid}}</style>
				<main><header>%s</header><h1>%s</h1><p>%s</p>%s<footer>%s</footer></main></html>
				"""
			.formatted(escape(s.title()), s.accent(), escape(s.brand()), escape(s.title()), escape(s.copy()),
					StudioPage.storyboard(s), escape(s.credit()));
	}

	private static String escape(String value) {
		return HtmlUtils.htmlEscape(value);
	}

	@GetMapping("/{project}/{revision}/preview")
	ResponseEntity<String> preview(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID project, @PathVariable int revision) {
		return html(document(source(user, workspace, project, revision)), false);
	}

	@GetMapping("/{project}/{revision}/document")
	ResponseEntity<String> export(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID project, @PathVariable int revision) {
		return html(document(source(user, workspace, project, revision)), true);
	}

	@GetMapping("/{project}/{revision}/office/{format}")
	ResponseEntity<byte[]> office(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID project, @PathVariable int revision, @PathVariable String format) {
		if (!List.of("docx", "odp").contains(format))
			throw KnowledgeStore.missing();
		boolean slide = format.equals("odp");
		return ResponseEntity.ok()
			.cacheControl(CacheControl.noStore())
			.contentType(MediaType.parseMediaType(slide ? StudioOffice.ODP : StudioOffice.DOCX))
			.header("Content-Disposition", "attachment; filename=brief-r" + revision + "." + format)
			.body(StudioOffice.render(source(user, workspace, project, revision), slide));
	}

	private static ResponseEntity<String> html(String page, boolean download) {
		return ResponseEntity.ok()
			.cacheControl(CacheControl.noStore())
			.contentType(new MediaType("text", "html", java.nio.charset.StandardCharsets.UTF_8))
			.header("Content-Security-Policy",
					"sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; form-action 'none'; base-uri 'none'")
			.header("X-Content-Type-Options", "nosniff")
			.header("Content-Disposition", download ? "attachment; filename=brief.html" : "inline")
			.body(page);
	}

	@PostMapping("/{project}/{revision}/publish")
	Release publish(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID project,
			@PathVariable int revision) {
		var scope = scope(user, workspace);
		return store.scoped(scope, () -> {
			var source = read(project, revision);
			if (!approved(project, revision))
				throw new ResponseStatusException(HttpStatus.CONFLICT, "Approve this brief revision before publishing");
			db.update(
					"INSERT INTO zincc.studio_release VALUES(?,?,?,?,?,?) ON CONFLICT(workspace_id,owner_id,project,revision) DO NOTHING",
					UUID.randomUUID(), workspace, scope.principal(), project, revision, document(source));
			return new Release(db.queryForObject(
					"SELECT id FROM zincc.studio_release WHERE owner_id=? AND project=? AND revision=?", UUID.class,
					scope.principal(), project, revision));
		});
	}

	@GetMapping("/pages/{id}")
	ResponseEntity<String> page(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID id) {
		return store.scoped(scope(user, workspace),
				() -> html(db.query("SELECT page FROM zincc.studio_release WHERE id=?", (r, n) -> r.getString(1), id)
					.stream()
					.findFirst()
					.orElseThrow(KnowledgeStore::missing), false));
	}

	@DeleteMapping("/pages/{id}")
	void withdraw(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID id) {
		store.scoped(scope(user, workspace), () -> db.update("DELETE FROM zincc.studio_release WHERE id=?", id));
	}

}
