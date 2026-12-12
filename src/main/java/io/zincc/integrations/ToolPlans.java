package io.zincc.integrations;

import java.util.*;
import javax.crypto.Cipher;
import tools.jackson.databind.json.JsonMapper;
import static io.zincc.integrations.IntegrationStore.*;

final class ToolPlans {

	record Call(String task, String source, boolean dependent, String app, String slug, String args, UUID ticket,
			String result) {
	}

	record Batch(UUID previous, List<Call> calls) {
	}

	record Work(UUID workspace, UUID owner, UUID id) {
	}

	record Snapshot(String state, List<Call> calls) {
	}

	final IntegrationStore store;

	private final JsonMapper json;

	private final ToolDesk desk;

	ToolPlans(IntegrationStore store, JsonMapper json, ToolDesk desk) {
		this.store = store;
		this.json = json;
		this.desk = desk;
	}

	List<Work> pending() {
		return store.db.query("SELECT * FROM zincc.pending_tool_work()", (rs,
				n) -> new Work(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class)));
	}

	Object runs(Scope s) {
		return store.scoped(s, () -> Map.of("runs", store.db.queryForList(
				"""
						SELECT id,state,created_at AS created FROM zincc.tool_plan
						WHERE state<>'continued' ORDER BY (state IN ('queued','running','waiting')) DESC,created_at DESC LIMIT 40
						""")));
	}

	private String seal(Scope s, UUID id, List<Call> rows) {
		return store.protect(Cipher.ENCRYPT_MODE, s, id, json.writeValueAsString(rows));
	}

	private Snapshot load(Scope s, UUID id) {
		return store.db.query("SELECT state,payload FROM zincc.tool_plan WHERE id=? FOR UPDATE", (rs, n) -> {
			var raw = store.protect(Cipher.DECRYPT_MODE, s, id, rs.getString(2));
			return new Snapshot(rs.getString(1), new ArrayList<>(List.of(json.readValue(raw, Call[].class))));
		}, id).stream().findFirst().orElseThrow(IntegrationStore::missing);
	}

	Object resume(Scope s, UUID id) {
		return store.scoped(s, () -> {
			var job = load(s, id);
			return Map.of("ticket", id, "state", job.state, "checkpoint", json.writeValueAsString(job.calls));
		});
	}

	Object submit(Scope s, UUID id, String body) {
		Batch batch;
		try {
			batch = json.readValue(body, Batch.class);
		}
		catch (RuntimeException e) {
			throw bad("Invalid plan");
		}
		if (id == null || batch == null || batch.calls == null || batch.calls.isEmpty() || batch.calls.size() > 4
				|| batch.calls.contains(null) || !id.equals(batch.calls.getFirst().ticket))
			throw bad("Invalid plan");
		return store.scoped(s, () -> {
			store.db.queryForMap("SELECT pg_advisory_xact_lock(hashtextextended(?,82))", s.toString());
			if (store.db.queryForObject("SELECT EXISTS(SELECT FROM zincc.tool_plan WHERE id=?)", Boolean.class, id))
				return resume(s, id);
			var rows = new ArrayList<Call>();
			if (batch.previous != null) {
				var prior = load(s, batch.previous);
				if (!prior.state.equals("waiting"))
					throw conflict("Already continued");
				for (var row : prior.calls)
					if (row.result != null)
						rows.add(row);
				store.db.update("UPDATE zincc.tool_plan SET state='continued' WHERE id=?", batch.previous);
			}
			if (rows.size() + batch.calls.size() > 4)
				throw bad("Too many calls");
			boolean later = false;
			for (var c : batch.calls) {
				later |= c != batch.calls.getFirst() && c.dependent;
				if (c.result != null || c.task == null || c.task.length() > 2000 || c.source == null
						|| c.source.length() > 100
						|| (later ? c.ticket != null || c.args != null || c.app != null || c.slug != null
								: c.ticket == null || c.app == null || c.slug == null || c.args == null
										|| c.args.length() > 16000))
					throw bad("Invalid approval boundary");
				rows.add(c);
			}
			store.db.update("INSERT INTO zincc.tool_plan VALUES(?,?,?,'queued',?,now())", id, s.workspace(), s.owner(),
					seal(s, id, rows));
			for (var c : batch.calls) {
				if (c.ticket == null)
					break;
				if (store.db.update("""
						UPDATE zincc.tool_ticket SET plan_id=? WHERE id=? AND state='preview' AND plan_id IS NULL
						AND app=? AND slug=? AND created_at>clock_timestamp()-interval '5 minutes'
						""", id, c.ticket, c.app, c.slug) != 1)
					throw conflict("Preview expired or already used");
			}
			return resume(s, id);
		});
	}

	// A retry reads the last committed cursor. Never replay a submitted call after a lost
	// acknowledgement.
	boolean advance(Scope s, UUID id) {
		var job = store.scoped(s, () -> {
			var j = load(s, id);
			if (store.db.update(
					"UPDATE zincc.tool_plan SET state='stopped' WHERE id=? AND state IN ('queued','running') AND created_at < now()-interval '30 minutes'",
					id) > 0)
				return null;
			if (!Set.of("queued", "running").contains(j.state))
				return null;
			store.db.update("UPDATE zincc.tool_plan SET state='running' WHERE id=?", id);
			return j;
		});
		if (job == null)
			return false;
		var rows = job.calls;
		var c = rows.stream().filter(r -> r.result == null).findFirst().orElseThrow();
		int i = rows.indexOf(c);
		boolean more = i + 1 < rows.size() && rows.get(i + 1).ticket != null;
		try {
			desk.action(s, new ToolDesk.Request("execute", null, c.app, c.slug, null, null, c.args, c.ticket), id,
					output -> {
						rows.set(i, new Call(c.task, c.source, c.dependent, c.app, c.slug, c.args, c.ticket, output));
						String state = more ? "running" : i + 1 == rows.size() ? "completed" : "waiting";
						if (store.db.update(
								"UPDATE zincc.tool_plan SET state=?,payload=? WHERE id=? AND state='running'", state,
								seal(s, id, rows), id) != 1)
							throw conflict("Plan stopped");
					});
			return more;
		}
		catch (org.springframework.web.server.ResponseStatusException ex) {
			store.scoped(s, () -> store.db.update("""
					UPDATE zincc.tool_plan SET state='stopped' WHERE id=? AND state='running'
					AND NOT EXISTS(SELECT FROM zincc.tool_ticket WHERE id=? AND state='completed')
					""", id, c.ticket));
			return false;
		}
	}

}
