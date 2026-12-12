package io.zincc.agents;

import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.LongAdder;
import static io.zincc.agents.AgentStore.*;

final class AgentMemory {

	record Note(UUID id, String topic, String fact, UUID sourceId, String sourceGoal, int revision) {
	}

	record Edit(UUID id, String topic, String fact, UUID sourceId, int expectedVersion) {
	}

	private record Snapshot(long epoch, long expires, List<Note> notes) {
	}

	private final AgentStore store;

	private final Map<Scope, Snapshot> cache = new LinkedHashMap<>(16, 0.75f, true);

	private final Object[] locks = new Object[32];

	final LongAdder loads = new LongAdder();

	AgentMemory(AgentStore store) {
		this.store = store;
		Arrays.setAll(locks, i -> new Object());
	}

	List<Note> recall(Scope scope, String query) {
		if (query == null || query.length() > 2000)
			throw bad();
		return store.authorized(scope, () -> {
			var words = terms(query);
			var notes = snapshot(scope);
			if (query.isBlank())
				return notes;
			record Match(Note note, int score) {
			}
			return notes.stream()
				.map(n -> new Match(n, score(words, n)))
				.filter(hit -> hit.score > 0)
				.sorted(Comparator.comparingInt(Match::score).reversed().thenComparing(hit -> hit.note.topic))
				.limit(8)
				.map(Match::note)
				.toList();
		});
	}

	record Recall(String method, List<Note> notes) {
	}

	Recall related(Scope scope, String query, java.util.Optional<io.zincc.knowledge.KnowledgeWorker> worker) {
		if (!text(query, 2000))
			throw bad();
		List<Note> notes = recall(scope, "");
		if (notes.isEmpty())
			return new Recall("empty", notes);
		if (worker.isEmpty())
			return new Recall("keyword", recall(scope, query));
		var texts = new ArrayList<String>();
		texts.add(query);
		for (var note : notes)
			texts.add(note.topic + " " + note.fact);
		double[][] vectors;
		try {
			vectors = worker.get().embedNotes(texts);
		}
		catch (org.springframework.web.server.ResponseStatusException unavailable) {
			return new Recall("keyword", recall(scope, query));
		}
		var ranked = hybrid(notes, query, vectors);
		// Inference runs outside the transaction. Never serve a stale revision after it.
		if (!notes.equals(recall(scope, "")))
			throw conflict();
		return new Recall("hybrid", ranked);
	}

	static List<Note> hybrid(List<Note> notes, String query, double[][] vectors) {
		record Hit(Note note, double score) {
		}
		var hits = new ArrayList<Hit>();
		var words = terms(query);
		for (int i = 0; i < notes.size(); i++) {
			double cosine = 0;
			for (int j = 0; j < vectors[0].length; j++)
				cosine += vectors[0][j] * vectors[i + 1][j];
			var note = notes.get(i);
			int lexical = score(words, note);
			if (lexical > 0 || cosine >= 0.32)
				hits.add(new Hit(note, cosine + 0.4 * lexical / (lexical + 6.0)));
		}
		return hits.stream()
			.sorted(Comparator.comparingDouble(Hit::score).reversed().thenComparing(h -> h.note.topic))
			.limit(8)
			.map(Hit::note)
			.toList();
	}

	private static final Set<String> STOP = Set.of("a", "an", "to", "in", "on", "the", "is", "are", "my", "and", "for",
			"can", "do", "does", "how", "what", "with", "you", "please", "remember", "we", "about", "our", "me", "of",
			"should", "did", "this", "from", "use");

	static Set<String> terms(String input) {
		var words = new LinkedHashSet<>(
				Arrays.asList(java.text.Normalizer.normalize(input, java.text.Normalizer.Form.NFKC)
					.toLowerCase(Locale.ROOT)
					.split("[^\\p{L}\\p{N}]+")));
		words.remove("");
		words.removeAll(STOP);
		return words;
	}

	static int score(Set<String> query, Note note) {
		var topic = terms(note.topic);
		var fact = terms(note.fact);
		int score = 0, matched = 0;
		for (var word : query) {
			if (topic.contains(word)) {
				score += 4;
				matched++;
			}
			else if (fact.contains(word)) {
				score += 2;
				matched++;
			}
		}
		return matched == 0 ? 0 : score + (matched == query.size() ? 10 : 0);
	}

	private List<Note> snapshot(Scope scope) {
		synchronized (locks[Math.floorMod(scope.hashCode(), locks.length)]) {
			long epoch = store.db.queryForObject("SELECT coalesce(max(generation),0) FROM zincc.memory_epoch",
					Long.class);
			long now = System.nanoTime();
			synchronized (cache) {
				var old = cache.get(scope);
				if (old != null && old.epoch == epoch && now - old.expires < 0)
					return old.notes;
			}
			var notes = List.copyOf(store.db.query("""
					SELECT m.id,m.topic,m.fact,m.source_id,r.goal,m.revision FROM zincc.agent_memory m
					JOIN zincc.agent_run r ON r.id=m.source_id ORDER BY m.topic LIMIT 64
					""", (r, n) -> new Note(r.getObject(1, UUID.class), r.getString(2), r.getString(3),
					r.getObject(4, UUID.class), r.getString(5), r.getInt(6))));
			loads.increment();
			synchronized (cache) {
				cache.put(scope, new Snapshot(epoch, now + TimeUnit.MINUTES.toNanos(2), notes));
				if (cache.size() > 64)
					cache.remove(cache.keySet().iterator().next());
			}
			return notes;
		}
	}

	void purgeExpired() {
		long now = System.nanoTime();
		synchronized (cache) {
			cache.values().removeIf(value -> now - value.expires >= 0);
		}
	}

	private void evict(Scope scope) {
		synchronized (cache) {
			cache.remove(scope);
		}
	}

	void edit(Scope scope, Edit e) {
		if (e.id == null || e.sourceId == null || !text(e.topic, 80) || !text(e.fact, 600) || e.expectedVersion < 0)
			throw bad();
		String topic = e.topic.strip().toLowerCase(Locale.ROOT);
		store.authorized(scope, () -> {
			store.db.queryForMap("SELECT pg_advisory_xact_lock(hashtextextended(?,71))", scope.toString());
			if (!Boolean.TRUE.equals(store.db.queryForObject(
					"SELECT EXISTS(SELECT 1 FROM zincc.agent_run WHERE id=? AND state='completed')", Boolean.class,
					e.sourceId)))
				throw missing();
			if (e.expectedVersion == 0) {
				if (store.db.queryForObject("SELECT count(*) FROM zincc.agent_memory", Long.class) >= 64)
					throw conflict();
				if (store.db.update(
						"INSERT INTO zincc.agent_memory(id,workspace_id,owner_id,source_id,topic,fact) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
						e.id, scope.workspace(), scope.actor(), e.sourceId, topic, e.fact.strip()) != 1)
					throw conflict();
			}
			else if (store.db.update(
					"UPDATE zincc.agent_memory SET fact=?,source_id=?,revision=revision+1 WHERE id=? AND topic=? AND revision=?",
					e.fact.strip(), e.sourceId, e.id, topic, e.expectedVersion) != 1)
				throw conflict();
			return true;
		});
		evict(scope);
	}

	void remove(Scope scope, UUID id, int revision) {
		store.authorized(scope, () -> {
			if (store.db.update("DELETE FROM zincc.agent_memory WHERE id=? AND revision=?", id, revision) != 1)
				throw conflict();
			return true;
		});
		evict(scope);
	}

}
