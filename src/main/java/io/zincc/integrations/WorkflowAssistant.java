package io.zincc.integrations;

import io.zincc.identity.SessionPrincipal;
import io.zincc.model.ModelGateway;
import java.util.*;
import java.util.concurrent.Semaphore;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;
import static io.zincc.integrations.IntegrationStore.*;

@RestController
@Profile("agents & oidc")
class WorkflowAssistant {

	record Brief(String pack, String route, String brief) {
	}

	private final IntegrationStore store;

	private final SessionPrincipal principals;

	private final WorkflowPacks packs;

	private final ModelGateway models;

	private final Semaphore capacity = new Semaphore(4);

	private static final JsonMapper JSON = JsonMapper.builder()
		.enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS, DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
		.build();

	WorkflowAssistant(IntegrationStore store, SessionPrincipal principals, WorkflowPacks packs, ModelGateway models) {
		this.store = store;
		this.principals = principals;
		this.packs = packs;
		this.models = models;
	}

	@PostMapping(IntegrationApi.BASE + "/workflows/interpret")
	Map<String, String> suggest(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@RequestBody Brief request) {
		var scope = new Scope(workspace, principals.resolve(user).orElseThrow(IntegrationStore::missing));
		store.scoped(scope, () -> true);
		var pack = packs.pack(request.pack());
		String brief = WorkflowPacks.text(request.brief(), 4000, true);
		var route = models.routes()
			.stream()
			.filter(r -> r.id().equals(request.route()))
			.findFirst()
			.orElseThrow(() -> bad("Choose a model route"));
		Map<String, String> labels = new LinkedHashMap<>();
		labels.put("reference", pack.referenceLabel());
		labels.put("source", "Evidence URL supplied by the user");
		pack.fields().forEach(f -> labels.put(f.key(), f.label()));
		String prompt = "Extract supplied values from the user's brief for " + pack.name()
				+ ". Return a JSON object with these keys and string values: " + JSON.writeValueAsString(labels)
				+ ". Copy each value verbatim from the brief. For missing values use an empty string. Do not act or invent. User brief:\n"
				+ brief;
		if (!capacity.tryAcquire())
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
		try {
			var result = models.text(route.id(), prompt).block();
			var fields = extract(result == null ? null : result.text(), brief, labels.keySet());
			return store.scoped(scope, () -> fields);
		}
		catch (ModelGateway.GatewayException ex) {
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Could not interpret the brief");
		}
		finally {
			capacity.release();
		}
	}

	static Map<String, String> extract(String raw, String brief, Set<String> keys) {
		if (raw == null || raw.length() > 12000)
			throw bad("Model returned an invalid draft");
		String text = raw.strip();
		if (text.startsWith("```json\n") && text.endsWith("```"))
			text = text.substring(8, text.length() - 3).strip();
		try {
			var node = JSON.readTree(text);
			if (!node.isObject() || !keys.containsAll(node.propertyNames()))
				throw bad("Model returned unknown fields");
			Map<String, String> result = new LinkedHashMap<>();
			for (String key : keys) {
				var value = node.get(key);
				if (value != null && value.isString() && !value.asString().isBlank()
						&& brief.contains(value.asString()))
					result.put(key, value.asString());
			}
			return result;
		}
		catch (tools.jackson.core.JacksonException ex) {
			throw bad("Model returned an invalid draft");
		}
	}

}
