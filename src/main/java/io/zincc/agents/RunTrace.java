package io.zincc.agents;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;
import static io.zincc.agents.AgentStore.*;

final class RunTrace {

	record Event(long seq, Instant at, int step, String event, int slot, String agent) {
	}

	private final Semaphore subscribers = new Semaphore(16);

	private final JsonMapper json = new JsonMapper();

	private final AgentStore store;

	RunTrace(AgentStore store) {
		this.store = store;
	}

	List<Event> snapshot(Scope scope, UUID id) {
		return store.authorized(scope, () -> {
			var events = store.db.query("""
					WITH participants AS (
					SELECT id,0 slot FROM zincc.agent_run WHERE id=?
					UNION ALL SELECT child_id,slot FROM zincc.team_member WHERE parent_id=?
					)
					SELECT t.seq,t.at_time,t.step,t.event,p.slot,v.name FROM participants p
					JOIN zincc.agent_run r ON r.id=p.id
					JOIN zincc.agent_version v ON v.agent_id=r.agent_id AND v.version=r.version
					JOIN zincc.run_trace t ON t.run_id=r.id
					ORDER BY t.seq
					""", (rs, n) -> new Event(rs.getLong(1), rs.getTimestamp(2).toInstant(), rs.getInt(3),
					rs.getString(4), rs.getInt(5), rs.getString(6)), id, id);
			if (events.stream().noneMatch(e -> e.slot == 0))
				throw missing();
			return events;
		});
	}

	// Snapshot frames avoid losing concurrently committed child events on reconnect.
	void stream(Scope scope, UUID id, HttpServletResponse response) throws IOException {
		if (!subscribers.tryAcquire())
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
		try {
			List<Event> previous = List.of();
			for (int i = 0; i < 40; i++) {
				var events = snapshot(scope, id);
				if (!events.equals(previous)) {
					response.setContentType("text/event-stream;charset=UTF-8");
					response.setHeader("Cache-Control", "no-store");
					response.setHeader("X-Accel-Buffering", "no");
					var out = response.getWriter();
					out.write("data: " + json.writeValueAsString(events) + "\n\n");
					boolean done = events.stream()
						.anyMatch(e -> e.slot == 0 && List.of("completed", "cancelled", "failed").contains(e.event));
					if (done)
						out.write("event: end\ndata: {}\n\n");
					if (out.checkError() || done)
						return;
					previous = events;
				}
				Thread.sleep(400);
			}
		}
		catch (InterruptedException interrupted) {
			Thread.currentThread().interrupt();
		}
		finally {
			subscribers.release();
		}
	}

}
