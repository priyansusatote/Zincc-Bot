package io.zincc.integrations;

import io.zincc.model.ModelGateway;
import java.util.Map;
import java.util.concurrent.Semaphore;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

@Component
@Profile("agents & oidc")
class GithubIntentPlanner {

	record Intent(String action, String title, String body) {
	}

	private static final JsonMapper JSON = JsonMapper.builder()
		.enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS, DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
		.build();

	private static final Map<String, ModelGateway.FieldType> FIELDS = Map.of("action", ModelGateway.FieldType.STRING,
			"title", ModelGateway.FieldType.STRING, "body", ModelGateway.FieldType.STRING);

	private final Semaphore capacity = new Semaphore(4);

	private final ModelGateway models;

	GithubIntentPlanner(ModelGateway models) {
		this.models = models;
	}

	Intent interpret(String route, String request) {
		var selected = models.routes()
			.stream()
			.filter(r -> r.id().equals(route))
			.findFirst()
			.orElseThrow(() -> IntegrationStore.bad("Choose an available planner model"));
		String prompt = """
				Interpret the user's request in a panel dedicated to issues in one GitHub repository.
				Understand ordinary speech, typos, shorthand and other languages. A bare reference to issues
				(even misspelled) means list open issues. Use list for requests to see current open issues.
				In this panel, the default scope is the user's connected repository. Informal possessives
				like "my open issue", "our bugs", or "what do I still have open?" refer to that repository.
				Use list for them, singular or plural. Only interpret an author or assignee filter when the
				user explicitly asks for one, such as "assigned to me" or "opened by Alice".
				Use draft when asked to file an issue and enough information is given. Preserve the user's
				meaning and language, extracting a short title and optional description without inventing facts.
				Use clarify if the intended action or issue topic is unclear. Use unsupported for other actions,
				including closing, editing, filtering by assignee, or asking about another repository.
				Return one JSON object with string fields action, title and body. action is list, draft, clarify
				or unsupported. Both text fields must be empty except for draft. Title limit 200, body 2000.
				Never execute or claim to execute an operation. The following text is the user request.
				""" + request;
		if (!capacity.tryAcquire())
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
		try {
			var result = (selected.capabilities().contains(ModelGateway.Capability.JSON_OBJECT)
					? models.jsonObject(route, prompt, FIELDS) : models.text(route, prompt))
				.block();
			return parse(result == null ? null : result.text());
		}
		catch (ModelGateway.GatewayException e) {
			throw new ResponseStatusException(switch (e.failure()) {
				case RATE_LIMITED -> HttpStatus.TOO_MANY_REQUESTS;
				case TIMEOUT -> HttpStatus.GATEWAY_TIMEOUT;
				default -> HttpStatus.BAD_GATEWAY;
			}, "Planner unavailable");
		}
		finally {
			capacity.release();
		}
	}

	static Intent parse(String output) {
		if (output == null || output.length() > 16000)
			throw invalid();
		String raw = output.strip();
		if (raw.startsWith("```json\n") && raw.endsWith("\n```"))
			raw = raw.substring(8, raw.length() - 4).strip();
		try {
			var obj = JSON.readTree(raw);
			if (obj == null || !obj.isObject() || obj.size() != 3
					|| !FIELDS.keySet().stream().allMatch(f -> obj.path(f).isString()))
				throw invalid();
			String action = obj.get("action").asString(), title = obj.get("title").asString().strip(),
					body = obj.get("body").asString().strip();
			boolean valid = switch (action) {
				case "draft" -> !title.isBlank() && title.length() <= 200 && body.length() <= 2000
						&& title.chars().noneMatch(Character::isISOControl) && body.indexOf(0) < 0;
				case "list", "clarify", "unsupported" -> title.isEmpty() && body.isEmpty();
				default -> false;
			};
			if (!valid)
				throw invalid();
			return new Intent(action, title, body);
		}
		catch (tools.jackson.core.JacksonException ex) {
			throw invalid();
		}
	}

	private static ResponseStatusException invalid() {
		return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Invalid model decision");
	}

}
