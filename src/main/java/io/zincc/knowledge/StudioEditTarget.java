package io.zincc.knowledge;

import java.util.ArrayList;
import tools.jackson.databind.json.JsonMapper;

record StudioEditTarget(String field, int layer) {
	static StudioEditTarget resolve(String field, StudioSource current) {
		if (field == null || field.isBlank())
			return null;
		if (current == null)
			throw KnowledgeStore.bad("Choose an existing design to target");
		if (field.equals("title") || field.equals("copy"))
			return new StudioEditTarget(field, -1);
		if (field.matches("layer-[0-9]{1,2}")) {
			int i = Integer.parseInt(field.substring(6));
			if (i < current.layers().size())
				return new StudioEditTarget(field, i);
		}
		throw KnowledgeStore.bad("Choose an existing design element");
	}

	String instructions(StudioSource s, JsonMapper json) {
		if (layer >= 0)
			return "Edit this one scene layer. Return precisely one JSON object with the same keys, using integer positions 0-100, size 1-60, depth 1-10, hex color and shape circle, square or triangle. Current layer: "
					+ json.writeValueAsString(s.layers().get(layer)) + "\nUser request: ";
		return "Edit only the " + field + ". Return only one JSON object like {\"value\":\"updated wording\"}. Maximum "
				+ (field.equals("title") ? 100 : 2400) + " characters. Current wording: "
				+ (field.equals("title") ? s.title() : s.copy()) + "\nUser request: ";
	}

	StudioSource merge(StudioSource s, String raw, JsonMapper json) {
		String title = s.title(), copy = s.copy();
		var layers = new ArrayList<>(s.layers());
		if (layer >= 0)
			layers.set(layer, json.readValue(raw, StudioSource.Layer.class));
		else {
			var result = json.readTree(raw);
			if (result == null || !result.isObject() || result.size() != 1 || !result.path("value").isString())
				throw new IllegalArgumentException("Invalid field edit");
			if (field.equals("title"))
				title = result.get("value").asString();
			else
				copy = result.get("value").asString();
		}
		return new StudioSource(title, copy, s.brand(), s.accent(), s.background(), s.credit(), s.seconds(), layers);
	}
}
