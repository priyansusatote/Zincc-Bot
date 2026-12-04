package io.zincc.model;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads one complete object. A text route may wrap it in a single Markdown code block.
 */
public final class ModelOutput {

	private static final JsonMapper JSON = JsonMapper.builder()
		.enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS, DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
		.build();

	private ModelOutput() {
	}

	public static JsonNode textObject(String reply, int limit) {
		if (reply == null || reply.length() > limit)
			throw invalid();
		String text = reply.strip();
		if (text.startsWith("```")) {
			int open = text.indexOf('\n');
			int close = text.lastIndexOf('\n');
			if (open < 0 || close <= open || !text.substring(close + 1).equals("```"))
				throw invalid();
			String label = text.substring(3, open).strip();
			if (!label.isEmpty() && !label.equalsIgnoreCase("json"))
				throw invalid();
			text = text.substring(open + 1, close);
		}
		return nativeObject(text);
	}

	static JsonNode nativeObject(String text) {
		try {
			var value = JSON.readTree(text);
			if (value == null || !value.isObject())
				throw invalid();
			return value;
		}
		catch (JacksonException ex) {
			throw invalid();
		}
	}

	private static ModelGateway.GatewayException invalid() {
		return new ModelGateway.GatewayException(ModelGateway.Failure.INVALID_OUTPUT);
	}

}
