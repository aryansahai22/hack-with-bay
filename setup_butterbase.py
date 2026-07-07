"""
setup_butterbase.py  ::  create the production tables in Butterbase.

Run once:
    .venv\\Scripts\\python setup_butterbase.py

Defines the app's schema declaratively and applies it (Butterbase diffs against
the current DB and runs only the needed migrations). Idempotent: re-running is
safe, it only applies changes.
"""

from butterbase import MCP, APP_ID

SCHEMA = {
    "tables": {
        # one row per verification run / meeting
        "meetings": {
            "columns": {
                "id": {"type": "uuid", "primaryKey": True, "default": "gen_random_uuid()"},
                "title": {"type": "text", "nullable": False},
                "created_at": {"type": "timestamptz", "default": "now()"},
            }
        },
        # one row per speech beat streamed from the transcript
        "beats": {
            "columns": {
                "id": {"type": "uuid", "primaryKey": True, "default": "gen_random_uuid()"},
                "meeting_id": {"type": "uuid", "references": "meetings.id"},
                "speaker": {"type": "text"},
                "idx": {"type": "integer"},
                "text": {"type": "text"},
                "created_at": {"type": "timestamptz", "default": "now()"},
            }
        },
        # one row per concept in a beat, labelled grounded or new
        "concept_hits": {
            "columns": {
                "id": {"type": "uuid", "primaryKey": True, "default": "gen_random_uuid()"},
                "meeting_id": {"type": "uuid", "references": "meetings.id"},
                "beat_id": {"type": "uuid", "references": "beats.id"},
                "concept": {"type": "text"},
                "status": {"type": "text"},  # 'grounded' | 'new'
                "created_at": {"type": "timestamptz", "default": "now()"},
            }
        },
        # AI insights per meeting (Phase F)
        "insights": {
            "columns": {
                "id": {"type": "uuid", "primaryKey": True, "default": "gen_random_uuid()"},
                "meeting_id": {"type": "uuid", "references": "meetings.id"},
                "idx": {"type": "integer"},
                "kind": {"type": "text"},  # 'intersection' | 'difference' | 'action'
                "body": {"type": "text"},
                "created_at": {"type": "timestamptz", "default": "now()"},
            }
        },
    }
}


def main():
    mcp = MCP()
    print("app:", APP_ID)

    print("\n--- dry run (preview changes) ---")
    preview = mcp.call("manage_schema", {"app_id": APP_ID, "action": "dry_run", "schema": SCHEMA})
    print(preview)

    print("\n--- apply ---")
    applied = mcp.call("manage_schema", {"app_id": APP_ID, "action": "apply", "schema": SCHEMA})
    print(applied)

    print("\n--- current schema ---")
    current = mcp.call("manage_schema", {"app_id": APP_ID, "action": "get"})
    tables = (current or {}).get("tables") if isinstance(current, dict) else None
    print("tables now:", list(tables.keys()) if isinstance(tables, dict) else current)


if __name__ == "__main__":
    main()
