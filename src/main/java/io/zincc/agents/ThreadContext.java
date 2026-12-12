package io.zincc.agents;

import java.util.*;
import tools.jackson.databind.json.JsonMapper;
import static io.zincc.agents.AgentStore.*;

final class ThreadContext {

	static final Set<String> MODES = Set.of("thread", "compact", "fresh");

	private static final JsonMapper JSON = new JsonMapper();

	record Turn(String question, String answer) {
	}

	record Meter(int characters, int limit, int turns, boolean trimmed) {
	}

	record Window(String history, Meter meter) {
	}

	record Preview(Meter recent, Meter compact) {
	}

	static List<Turn> recent(AgentStore store, UUID agent, int version) {
		return store.db.query("""
				SELECT goal, outcome FROM zincc.agent_run
				WHERE agent_id=? AND version=? AND mode IN ('thread','compact','fresh')
				AND state='completed' AND observation='' AND outcome LIKE 'Model response: %'
				AND created_at >= COALESCE((SELECT max(created_at) FROM zincc.agent_run
				WHERE agent_id=? AND version=? AND mode='fresh'), '-infinity'::timestamptz)
				ORDER BY created_at DESC,id LIMIT 25
				""", (rs, n) -> new Turn(rs.getString(1), rs.getString(2).substring("Model response: ".length())),
				agent, version, agent, version);
	}

	// Prefer recent whole turns. Keep a bounded excerpt of an oversized latest turn.
	static Window pack(List<Turn> newest, int limit) {
		var kept = new ArrayDeque<String>();
		int size = 0;
		boolean trimmed = false;
		for (var turn : newest) {
			String encoded = JSON.writeValueAsString(turn);
			if (kept.isEmpty() && encoded.length() + 2 > limit) {
				int cap = limit / 2;
				do {
					encoded = JSON.writeValueAsString(new Turn(clip(turn.question, cap), clip(turn.answer, cap)));
					cap /= 2;
				}
				while (encoded.length() + 2 > limit && cap > 0);
				trimmed = true;
			}
			int next = size + encoded.length() + (kept.isEmpty() ? 2 : 1);
			if (next > limit || kept.size() == 24)
				break;
			kept.addFirst(encoded);
			size = next;
		}
		return new Window(kept.isEmpty() ? "" : "[" + String.join(",", kept) + "]",
				new Meter(size, limit, kept.size(), trimmed || kept.size() < newest.size()));
	}

	static String clip(String text, int cap) {
		if (text.length() <= cap)
			return text;
		int end = Character.isHighSurrogate(text.charAt(cap - 1)) ? cap - 1 : cap;
		return text.substring(0, end) + "…";
	}

	static Preview preview(AgentStore store, UUID agent, int version) {
		var turns = recent(store, agent, version);
		return new Preview(pack(turns, 6000).meter, pack(turns, 1800).meter);
	}

	private ThreadContext() {
	}

}
