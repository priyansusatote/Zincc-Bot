package io.zincc.integrations;

import io.zincc.identity.SessionPrincipal;
import io.zincc.model.ModelGateway;
import tools.jackson.databind.JsonNode;
import java.util.*;
import java.util.concurrent.Semaphore;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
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

	private static final JsonMapper JSON = new JsonMapper();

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
			// Every extraction field is optional. Individual values still require source
			// evidence.
			var result = models.draftObject(request.route(), prompt, Map.of(), 12000).block();
			var fields = extract(result.object(), brief, labels.keySet());
			return store.scoped(scope, () -> fields);
		}
		catch (ModelGateway.GatewayException ex) {
			throw new ResponseStatusException(switch (ex.failure()) {
				case RATE_LIMITED -> HttpStatus.TOO_MANY_REQUESTS;
				case TIMEOUT -> HttpStatus.GATEWAY_TIMEOUT;
				case PROVIDER_ERROR -> HttpStatus.SERVICE_UNAVAILABLE;
				case UNKNOWN_ROUTE, UNSUPPORTED, INVALID_REQUEST -> HttpStatus.BAD_REQUEST;
				case INVALID_OUTPUT, OUTPUT_LIMIT -> HttpStatus.BAD_GATEWAY;
			}, "Could not interpret the brief");
		}
		finally {
			capacity.release();
		}
	}

	static Map<String, String> extract(JsonNode node, String brief, Set<String> keys) {
		if (!keys.containsAll(node.propertyNames()))
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Model returned unknown fields");
		Map<String, String> result = new LinkedHashMap<>();
		for (String key : node.propertyNames()) {
			var value = node.get(key);
			if (!value.isString())
				throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Model returned a non-text field");
			if (!value.asString().isBlank() && brief.contains(value.asString()))
				result.put(key, value.asString());
		}
		return result;
	}

}
