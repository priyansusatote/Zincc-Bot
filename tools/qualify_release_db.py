"""Exercise admission, operator controls and a logical restore on disposable PostgreSQL."""
import json
import math
from pathlib import Path
import subprocess
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
IMAGE = "postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1"


def docker(*args, data=None):
    return subprocess.run(["docker", *map(str, args)], input=data, capture_output=True,
                          text=True, check=True).stdout.strip()


def drill():
    container = docker("run", "--pull", "never", "--network", "none", "--detach", "--rm",
                       "-e", "POSTGRES_HOST_AUTH_METHOD=trust", IMAGE)
    ws, actor, agent, org, colleague = (str(uuid.uuid4()) for _ in range(5))

    def sql(query, database="postgres", *variables):
        return docker("exec", "-i", container, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
                      "-U", "postgres", "-d", database, *variables, data=query)

    def script(name, **values):
        flags = [part for key, value in values.items() for part in ("-v", f"{key}={value}")]
        return sql((ROOT / "ops" / name).read_text(), "postgres", *flags)

    try:
        for _ in range(60):
            try:
                docker("exec", container, "pg_isready", "-h", "127.0.0.1")
                break
            except subprocess.CalledProcessError:
                time.sleep(1)
        sql("CREATE ROLE zincc_reader; CREATE ROLE runtime LOGIN IN ROLE zincc_reader; CREATE SCHEMA zincc;")
        migrations = sorted((ROOT / "src/main/resources/db/migration").glob("V*.sql"),
                            key=lambda p: int(p.name.split("__")[0][1:]))
        for migration in migrations:
            if int(migration.name.split("__")[0][1:]) >= 19:
                continue
            sql("BEGIN;\n" + migration.read_text(encoding="utf-8") + "\nCOMMIT;")
        sql(f"""INSERT INTO zincc.organization VALUES('{org}');
                INSERT INTO zincc.principal VALUES('{actor}'),('{colleague}');
                INSERT INTO zincc.workspace VALUES('{ws}','{org}','Test');
                INSERT INTO zincc.workspace_membership VALUES('{ws}','{actor}','owner');
                INSERT INTO zincc.agent VALUES('{agent}','{ws}','{actor}',NULL,1);
                INSERT INTO zincc.agent_version(agent_id,version,name,instructions,route,can_read,can_write)
                VALUES('{agent}',1,'Synthetic','Synthetic','fixture',true,false);""")
        sql(f"""INSERT INTO zincc.agent_run(id,workspace_id,actor_id,agent_id,version,goal,mode,state,created_at)
                SELECT gen_random_uuid(),'{ws}','{actor}','{agent}',1,'Pre-upgrade','list','completed',
                       now()-make_interval(days=>n) FROM (VALUES(0),(2)) days(n);""")
        for migration in migrations:
            if int(migration.name.split("__")[0][1:]) >= 19:
                sql("BEGIN;\n" + migration.read_text(encoding="utf-8") + "\nCOMMIT;")
        assert sql("SELECT admitted FROM zincc.workspace_operations") == "1"
        script("team-member.sql", workspace=ws, principal=colleague, role="member")
        try:
            script("team-member.sql", workspace=ws, principal=actor, role="remove")
        except subprocess.CalledProcessError as error:
            if "Assign another owner" not in error.stderr:
                raise
        else:
            raise RuntimeError("Last owner removal was accepted")
        script("team-policy.sql", workspace=ws, daily_limit="101", audit_days="7")
        bench = f"""BEGIN;
SELECT set_config('zincc.workspace_id','{ws}',true), set_config('zincc.principal_id','{actor}',true);
SELECT set_config('bench.run',gen_random_uuid()::text,true);
INSERT INTO zincc.agent_run(id,workspace_id,actor_id,agent_id,version,goal,mode,state)
VALUES(current_setting('bench.run')::uuid,'{ws}','{actor}','{agent}',1,'Synthetic','list','queued');
INSERT INTO zincc.agent_outbox(run_id) VALUES(current_setting('bench.run')::uuid);
COMMIT;
"""
        docker("exec", "-i", container, "sh", "-c", "cat > /tmp/run.sql", data=bench)
        docker("exec", "-w", "/tmp", container, "pgbench", "-n", "-c", "10", "-j", "4",
               "-t", "10", "-l", "-U", "runtime", "-f", "/tmp/run.sql", "postgres")
        timings = sorted(float(line.split()[2])/1000 for line in docker(
            "exec", container, "sh", "-c", "cat /tmp/pgbench_log.*").splitlines())
        assert len(timings) == 100
        try:
            sql("SET ROLE runtime;\n" + bench)
        except subprocess.CalledProcessError as error:
            if "Workspace daily agent run limit" not in error.stderr:
                raise
        else:
            raise RuntimeError("Run 101 was accepted")
        audit = script("audit-export.sql", workspace=ws)
        assert "policy.changed" in audit and "membership.insert" in audit and "Synthetic" not in audit
        sql("UPDATE zincc.workspace_admin_event SET occurred_at=now()-interval '10 days' WHERE action='membership.insert'")
        script("audit-expire.sql", workspace=ws)
        assert "membership.insert" not in script("audit-export.sql", workspace=ws)
        # An ambiguous effect must survive exactly as recorded, without dispatching a worker.
        sql("UPDATE zincc.agent_run SET state='unknown' WHERE id=(SELECT min(run_id::text)::uuid FROM zincc.agent_outbox)")
        projection = """SELECT md5(string_agg(id::text||state,',' ORDER BY id)),count(*) FROM zincc.agent_run;
            SELECT count(*) FROM zincc.agent_outbox; SELECT admitted FROM zincc.workspace_operations;
            SELECT count(*) FROM zincc.agent_run WHERE state='unknown';"""
        before = sql(projection)
        assert before.splitlines()[0].endswith("|102")
        assert before.splitlines()[1:] == ["100", "101", "1"]
        started = time.monotonic()
        docker("exec", container, "pg_dump", "-U", "postgres", "-Fc", "-f", "/tmp/snapshot.dump", "postgres")
        captured = time.monotonic()
        # Simulate an offboarding that postdates the snapshot and carry it into quarantine.
        script("team-member.sql", workspace=ws, principal=colleague, role="remove")
        docker("exec", container, "createdb", "-U", "postgres", "quarantine")
        docker("exec", container, "pg_restore", "-U", "postgres", "--exit-on-error", "--single-transaction",
               "-d", "quarantine", "/tmp/snapshot.dump")
        assert sql(projection, "quarantine") == before
        member_script = (ROOT / "ops/team-member.sql").read_text()
        sql(member_script, "quarantine", "-v", "workspace="+ws, "-v", "principal="+colleague, "-v", "role=remove")
        assert sql(f"SELECT count(*) FROM zincc.workspace_membership WHERE principal_id='{colleague}'",
                   "quarantine") == "0"
        return {"admissions": len(timings), "clients": 10, "p50_db_ms": timings[49],
                "p95_db_ms": timings[math.ceil(len(timings)*.95)-1], "provider_calls": 0,
                "dump_seconds": round(captured-started, 3),
                "restore_and_reconcile_seconds": round(time.monotonic()-captured, 3),
                "snapshot_bytes": int(docker("exec", container, "stat", "-c", "%s", "/tmp/snapshot.dump"))}
    finally:
        docker("stop", "-t", "1", container)


if __name__ == "__main__":
    try:
        print(json.dumps(drill(), indent=2))
    except subprocess.CalledProcessError as failure:
        raise SystemExit(failure.stderr)
