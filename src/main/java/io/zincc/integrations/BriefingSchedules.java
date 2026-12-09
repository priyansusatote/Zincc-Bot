package io.zincc.integrations;

import java.time.Instant;
import java.util.*;
import static io.zincc.integrations.IntegrationStore.*;

final class BriefingSchedules {

	record Draft(UUID id, String name, String time, String zone, List<UUID> feeds, int version, String digest,
			String reviewRoute, String githubTarget, String replaceDigest) {
		Draft(UUID id, String name, String time, String zone, List<UUID> feeds, int version, String digest,
				String reviewRoute, String githubTarget) {
			this(id, name, time, zone, feeds, version, digest, reviewRoute, githubTarget, null);
		}

		Draft(UUID id, String name, String time, String zone, List<UUID> feeds, int version, String digest) {
			this(id, name, time, zone, feeds, version, digest, null, null);
		}
	}

	record Summary(UUID id, String name, String time, String zone, boolean paused, Instant nextTime, boolean sample,
			String reviewRoute) {
	}

	record Directory(SkillCatalog.Skill skill, boolean installed, List<Summary> schedules, SkillCatalog.Skill upgrade) {
	}

	private final IntegrationStore store;

	private final Routines routines;

	BriefingSchedules(IntegrationStore store, Routines routines) {
		this.store = store;
		this.routines = routines;
	}

	private List<Integer> versions() {
		return store.db.queryForList("SELECT version FROM zincc.skill_install WHERE package='briefing'", Integer.class);
	}

	Directory directory(Scope scope) {
		return store.scoped(scope, () -> {
			var versions = versions();
			var schedules = store.db.query("""
					SELECT r.id,r.name,r.local_time,r.zone,r.paused,r.next_time,
					EXISTS(SELECT 1 FROM zincc.feed f WHERE f.id=ANY(r.feeds) AND f.fixture), r.review_route
					FROM zincc.routine r WHERE r.package='briefing' AND r.trigger_kind='daily'
					ORDER BY r.paused,r.next_time NULLS LAST,r.id
					""", (r, n) -> new Summary(r.getObject(1, UUID.class), r.getString(2),
					r.getTime(3).toLocalTime().toString(), r.getString(4), r.getBoolean(5),
					r.getTimestamp(6) == null ? null : r.getTimestamp(6).toInstant(), r.getBoolean(7), r.getString(8)));
			return new Directory(store.skill("briefing", versions.isEmpty() ? 2 : versions.getFirst()),
					!versions.isEmpty(), schedules, versions.contains(1) ? store.skill("briefing", 2) : null);
		});
	}

	UUID save(Scope scope, Draft d) {
		if (d.id == null || d.name == null || d.name.isBlank() || d.name.length() > 80 || d.feeds == null
				|| d.feeds.isEmpty() || d.feeds.size() > 4 || d.feeds.stream().anyMatch(Objects::isNull)
				|| new HashSet<>(d.feeds).size() != d.feeds.size() || d.time == null
				|| !d.time.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]") || d.zone == null || d.zone.length() > 80)
			throw bad("Choose up to four sources and a daily time");
		return store.scoped(scope, () -> {
			store.lock(scope);
			var skill = store.skill("briefing", d.version);
			if (!skill.digest().equals(d.digest))
				throw conflict("Review the briefing permissions again");
			var ids = d.feeds.stream().sorted().toList();
			String array = "{" + String.join(",", ids.stream().map(UUID::toString).toList()) + "}";
			var prior = store.db.queryForList(
					"""
							SELECT package='briefing' AND trigger_kind='daily' AND name=? AND zone=? AND local_time=CAST(? AS time)
							AND version=? AND digest=? AND feeds=CAST(? AS uuid[]) AND review_route IS NOT DISTINCT FROM ?
							AND github_target IS NOT DISTINCT FROM ? FROM zincc.routine WHERE id=?
							""",
					Boolean.class, d.name.strip(), d.zone, d.time, d.version, d.digest, array, d.reviewRoute,
					d.githubTarget, d.id);
			if (!prior.isEmpty()) {
				if (!prior.getFirst())
					throw conflict("Schedule already exists with different settings");
				return d.id;
			}
			var current = versions();
			boolean replacing = d.replaceDigest != null;
			if (replacing
					? !current.equals(List.of(1)) || d.version != 2 || d.reviewRoute == null
							|| !store.skill("briefing", 1).digest().equals(d.replaceDigest)
					: !current.isEmpty() && current.getFirst() != d.version)
				throw conflict("Briefing permissions changed");
			var providers = store.db.queryForList("""
					SELECT provider FROM zincc.feed WHERE id=ANY(CAST(? AS uuid[])) AND state='ready'
					AND synced_at>now()-interval '10 minutes' ORDER BY id FOR SHARE
					""", String.class, array);
			if (providers.size() != ids.size() || !skill.permissions().containsAll(providers))
				throw conflict("Refresh the briefing and review the selected sources");
			if (current.isEmpty() || replacing)
				store.install(scope, "briefing", d.version, d.digest, Set.copyOf(skill.permissions()));
			UUID saved = routines.create(scope,
					new Routines.Create(d.name, "briefing", d.version, "daily", d.zone, d.time, ids, null, null), d.id);
			if (d.reviewRoute != null || d.githubTarget != null)
				routines.bindMorning(saved, d.reviewRoute, d.githubTarget);
			return saved;
		});
	}

}
