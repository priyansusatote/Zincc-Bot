package io.zincc.integrations;

import io.zincc.identity.SessionPrincipal;
import io.zincc.knowledge.KnowledgeReports;
import org.springframework.beans.factory.ObjectProvider;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;
import static io.zincc.integrations.IntegrationStore.*;

@RestController
@Profile("agents & oidc")
@RequestMapping(IntegrationApi.BASE + "/workflows")
class WorkflowApi {

	@ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
	org.springframework.http.ResponseEntity<Map<String, String>> problem(
			org.springframework.web.server.ResponseStatusException error) {
		return org.springframework.http.ResponseEntity.status(error.getStatusCode())
			.body(Map.of("detail", Objects.toString(error.getReason(), "Case or grant unavailable")));
	}

	record Case(UUID id, String pack, Map<String, String> fields, String summary, String state, String receipt,
			java.time.Instant createdAt) {
	}

	record View(List<WorkflowPacks.Pack> catalog, List<Case> cases, Map<String, WorkflowProviders.Target> providers) {
	}

	record Draft(UUID id, String pack, Map<String, String> fields) {
	}

	record Change(String action, String receipt) {
	}

	private final IntegrationStore store;

	private final SessionPrincipal principals;

	private final WorkflowPacks packs;

	private final JsonMapper json;

	private final ObjectProvider<KnowledgeReports> reports;

	private final WorkflowProviders providers;

	private final RowMapper<Case> row;

	WorkflowApi(IntegrationStore store, SessionPrincipal principals, WorkflowPacks packs, JsonMapper json,
			ObjectProvider<KnowledgeReports> reports, WorkflowProviders providers) {
		this.providers = providers;
		this.reports = reports;
		this.store = store;
		this.principals = principals;
		this.packs = packs;
		this.json = json;
		this.row = (rs, n) -> new Case(rs.getObject("id", UUID.class), rs.getString("pack"),
				json.readValue(rs.getString("fields"), new TypeReference<Map<String, String>>() {
				}), rs.getString("summary"), rs.getString("state"), rs.getString("receipt"),
				rs.getTimestamp("created_at").toInstant());
	}

	private Scope scope(OidcUser user, UUID w) {
		return new Scope(w, principals.resolve(user).orElseThrow(IntegrationStore::missing));
	}

	record Dashboard(UUID document, UUID id, String name) {
	}

	@GetMapping("/expense-sources")
	List<Dashboard> sources(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace) {
		return store.scoped(scope(user, workspace), () -> store.db.query(
				"SELECT document_id,id,name FROM zincc.document_dashboard ORDER BY name,id LIMIT 100",
				(rs, n) -> new Dashboard(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3))));
	}

	@GetMapping("/expense-sources/{document}/{id}")
	KnowledgeReports.AmountEvidence amount(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID document, @PathVariable UUID id) {
		var scope = scope(user, workspace);
		var service = reports.getIfAvailable();
		if (service == null)
			throw conflict("Enable the private document worker to read a receipt dashboard");
		return service.amountEvidence(workspace, scope.owner(), document, id);
	}

	@GetMapping
	View view(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace) {
		var s = scope(user, workspace);
		return store.scoped(s,
				() -> new View(packs.catalog,
						store.db.query("SELECT * FROM zincc.workflow_case ORDER BY created_at DESC,id LIMIT 100", row),
						providers.targets(s)));
	}

	record Delivery(WorkflowProviders.Target target, boolean checkOnly) {
	}

	@PostMapping("/{id}/price")
	WorkflowProviders.PriceAlert price(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID id) {
		var s = scope(user, workspace);
		var c = store.scoped(s,
				() -> store.db.query("SELECT * FROM zincc.workflow_case WHERE id=? AND pack='paper'", row, id)
					.stream()
					.findFirst()
					.orElseThrow(IntegrationStore::missing));
		var observation = providers.checkPrice(s, c);
		return store.scoped(s, () -> observation);
	}

	@PostMapping("/{id}/registry")
	WorkflowProviders.Filing filing(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID id) {
		var s = scope(user, workspace);
		String number = store.scoped(s,
				() -> store.db
					.query("SELECT fields->>'reference' FROM zincc.workflow_case WHERE id=? AND pack='permits'",
							(rs, n) -> rs.getString(1), id)
					.stream()
					.findFirst()
					.orElseThrow(IntegrationStore::missing));
		var filing = providers.filing(number);
		return store.scoped(s, () -> filing);
	}

	@PostMapping("/{id}/delivery")
	Case deliver(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID id,
			@RequestBody Delivery command) {
		var s = scope(user, workspace);
		var item = store.scoped(s, () -> {
			Case c = store.db.query("SELECT * FROM zincc.workflow_case WHERE id=? FOR UPDATE", row, id)
				.stream()
				.findFirst()
				.orElseThrow(IntegrationStore::missing);
			var target = providers.targets(s).get(c.pack());
			if (target == null || !target.equals(command.target()))
				throw conflict("Review the current provider and destination");
			providers.validateTarget(c, target);
			if (c.state().equals("verified"))
				return c;
			if (command.checkOnly()) {
				if (!c.state().equals("checking") || !target.binding()
					.equals(store.db.queryForObject("SELECT provider_target FROM zincc.workflow_case WHERE id=?",
							String.class, id)))
					throw conflict("No matching dispatch to check");
			}
			else {
				if (!c.state().equals("recorded"))
					throw conflict("Review the existing dispatch before continuing");
				store.db.update("UPDATE zincc.workflow_case SET state='checking',provider_target=? WHERE id=?",
						target.binding(), id);
			}
			return c;
		});
		if (item.state().equals("verified"))
			return item;
		String receipt = providers.perform(s, item, command.target(), !command.checkOnly());
		return store.scoped(s, () -> store.db.queryForObject(
				"UPDATE zincc.workflow_case SET state='verified',receipt=? WHERE id=? AND provider_target=? AND state IN ('checking','verified') RETURNING *",
				row, receipt, id, command.target().binding()));
	}

	@PostMapping
	Case prepare(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @RequestBody Draft draft) {
		if (draft.id() == null)
			throw bad("Missing attempt ID");
		var s = scope(user, workspace);
		boolean offerSource = "booking".equals(draft.pack()) && draft.fields() != null
				&& ("/api/workspaces/" + workspace + "/integrations/workflows/offers")
					.equals(draft.fields().get("source"));
		if (!offerSource && draft.fields() != null
				&& Objects.toString(draft.fields().get("source"), "").startsWith("/")) {
			String path = draft.fields().get("source");
			var match = java.util.regex.Pattern
				.compile("/api/workspaces/" + workspace + "/knowledge/(" + WorkflowPacks.UUID_PATTERN + ")/dashboards/("
						+ WorkflowPacks.UUID_PATTERN + ")/export[?]revision=([1-9][0-9]{0,8})")
				.matcher(path);
			if (!"expenses".equals(draft.pack()) || !match.matches())
				throw bad("Invalid saved receipt source");
			var evidence = amount(user, workspace, UUID.fromString(match.group(1)), UUID.fromString(match.group(2)));
			if (evidence.revision() != Integer.parseInt(match.group(3)))
				throw conflict("Receipt dashboard changed");
			var valid = packs.prepare(packs.pack(draft.pack()), draft.fields());
			if (!evidence.currency().equals(valid.fields().get("currency"))
					|| new java.math.BigDecimal(evidence.total())
						.compareTo(new java.math.BigDecimal(valid.fields().get("statement"))) != 0)
				throw conflict("Dashboard total or currency differs from statement");
		}
		return store.scoped(s, () -> {
			var preview = packs.prepare(packs.pack(draft.pack()), draft.fields());
			String reference = preview.fields().get("reference").toLowerCase(Locale.ROOT);
			store.db.update("""
					INSERT INTO zincc.workflow_case(workspace_id,owner_id,id,pack,reference,fields,summary)
					VALUES(?,?,?,?,?,?::jsonb,?) ON CONFLICT DO NOTHING
					""", workspace, s.owner(), draft.id(), draft.pack(), reference,
					json.writeValueAsString(preview.fields()), preview.summary());
			var result = store.db.query("SELECT * FROM zincc.workflow_case WHERE id=? OR (pack=? AND reference=?)", row,
					draft.id(), draft.pack(), reference);
			if (result.size() != 1 || !result.getFirst().pack().equals(draft.pack())
					|| !result.getFirst().fields().equals(preview.fields()))
				throw conflict("This attempt or source reference already belongs to a different case");
			return result.getFirst();
		});
	}

	@PostMapping("/{id}")
	Case change(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID id,
			@RequestBody Change change) {
		return store.scoped(scope(user, workspace), () -> {
			Case c = store.db.query("SELECT * FROM zincc.workflow_case WHERE id=? FOR UPDATE", row, id)
				.stream()
				.findFirst()
				.orElseThrow(IntegrationStore::missing);
			String target;
			String evidence = "";
			switch (Objects.toString(change.action(), "")) {
				case "reserve", "cancel-reservation" -> {
					boolean cancel = change.action().equals("cancel-reservation");
					target = cancel ? "cancelled" : "reserved";
					if (c.state().equals(target))
						return c;
					if (!c.state().equals(cancel ? "reserved" : "recorded"))
						throw conflict("Review the current reservation state");
					WorkflowBookings.update(store, c, cancel);
					evidence = "/api/workspaces/" + workspace + "/integrations/workflows/" + id + "/export";
				}
				case "record" -> {
					target = "recorded";
					if (!List.of("prepared", target).contains(c.state()))
						throw conflict("The case has already advanced");
				}
				case "withdraw" -> {
					target = "withdrawn";
					if (!List.of("prepared", target).contains(c.state()))
						throw conflict("Only an unrecorded draft can be withdrawn");
				}
				case "attest" -> {
					target = "attested";
					evidence = WorkflowPacks.source(change.receipt());
					if (c.pack().equals("paper") || !List.of("recorded", target).contains(c.state()))
						throw conflict("Record an eligible case first");
					if (c.state().equals(target) && !c.receipt().equals(evidence))
						throw conflict("Different confirmation already recorded");
				}
				default -> throw bad("Unknown case action");
			}
			return store.db.queryForObject("UPDATE zincc.workflow_case SET state=?,receipt=? WHERE id=? RETURNING *",
					row, target, evidence, id);
		});
	}

	@GetMapping("/{id}/export")
	org.springframework.http.ResponseEntity<byte[]> export(@AuthenticationPrincipal OidcUser user,
			@PathVariable UUID workspace, @PathVariable UUID id) {
		Case c = store.scoped(scope(user, workspace),
				() -> store.db.query("SELECT * FROM zincc.workflow_case WHERE id=?", row, id)
					.stream()
					.findFirst()
					.orElseThrow(IntegrationStore::missing));
		if (!Set.of("recorded", "attested", "checking", "verified", "reserved", "cancelled").contains(c.state()))
			throw conflict("Record the case before exporting it");
		var file = WorkflowExport.file(c, json);
		return org.springframework.http.ResponseEntity.ok()
			.header("Content-Disposition",
					"attachment; filename=\"" + c.pack() + "-" + id + "." + file.extension() + "\"")
			.header("Cache-Control", "no-store")
			.header("Content-Type", file.type())
			.body(file.bytes());
	}

}
