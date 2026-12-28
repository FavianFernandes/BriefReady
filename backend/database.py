"""PostgreSQL connection and schema setup for BriefReady's client portal."""
import os
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from psycopg.rows import dict_row

load_dotenv(Path(__file__).with_name(".env"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS briefready_projects (
    id UUID PRIMARY KEY,
    owner_token_hash TEXT NOT NULL,
    client_token_hash TEXT NOT NULL,
    content JSONB NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    developer_approved_revision INTEGER,
    client_approved_revision INTEGER,
    locked BOOLEAN NOT NULL DEFAULT FALSE,
    edit_deadline TIMESTAMPTZ,
    access_requested BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS briefready_activity (
    id BIGSERIAL PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES briefready_projects(id) ON DELETE CASCADE,
    actor TEXT NOT NULL CHECK (actor IN ('developer', 'client')),
    action TEXT NOT NULL,
    revision INTEGER NOT NULL,
    changes JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS briefready_activity_project_id_idx
ON briefready_activity(project_id, id);
CREATE SCHEMA IF NOT EXISTS br_workspace;
CREATE TABLE IF NOT EXISTS br_workspace.links (
 id UUID PRIMARY KEY, project_id UUID NOT NULL REFERENCES briefready_projects ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('client','handoff')),
 label TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ,
 issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), payload JSONB,
 CHECK ((kind='handoff')=(payload IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS br_link_project ON br_workspace.links(project_id);
-- Existing links have a 30 day grace period from the first migration.
-- Keep the row on revocation. Re-running this migration cannot resurrect it.
INSERT INTO br_workspace.links(id,project_id,token_hash,kind,label,expires_at)
 SELECT id,id,client_token_hash,'client','Original client',NOW()+interval '30 days'
 FROM briefready_projects ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS br_workspace.reviews (
 project_id UUID REFERENCES briefready_projects ON DELETE CASCADE,
 revision INTEGER NOT NULL, source TEXT NOT NULL, fingerprint TEXT NOT NULL,
 outcome TEXT NOT NULL, trace JSONB NOT NULL, reviewed_at TIMESTAMPTZ DEFAULT NOW(),
 PRIMARY KEY(project_id,revision)
);
CREATE INDEX IF NOT EXISTS br_review_source ON br_workspace.reviews(project_id,source,revision DESC);
CREATE TABLE IF NOT EXISTS br_workspace.versions (
 project_id UUID REFERENCES briefready_projects ON DELETE CASCADE,
 revision INTEGER, content JSONB NOT NULL, locked BOOLEAN NOT NULL,
 saved_at TIMESTAMPTZ NOT NULL, PRIMARY KEY(project_id,revision)
);
CREATE TABLE IF NOT EXISTS br_workspace.images (
 project_id UUID REFERENCES briefready_projects ON DELETE CASCADE,
 id UUID, data BYTEA NOT NULL, PRIMARY KEY(project_id,id)
);
CREATE TABLE IF NOT EXISTS br_workspace.presence (
 project_id UUID REFERENCES briefready_projects ON DELETE CASCADE,
 role TEXT, session_id UUID, name TEXT, field TEXT, seen TIMESTAMPTZ,
 PRIMARY KEY(project_id,role,session_id)
);
ALTER TABLE br_workspace.presence ADD COLUMN IF NOT EXISTS link_id UUID;
ALTER TABLE briefready_projects ADD COLUMN IF NOT EXISTS access_reason TEXT;
CREATE TABLE IF NOT EXISTS br_workspace.receipts (
 project_id UUID REFERENCES briefready_projects ON DELETE CASCADE,
 role TEXT, cursor_id BIGINT NOT NULL, PRIMARY KEY(project_id,role)
);
CREATE OR REPLACE FUNCTION br_workspace.capture_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO br_workspace.versions VALUES
 (NEW.id,NEW.revision,NEW.content,NEW.locked,NEW.updated_at)
 ON CONFLICT(project_id,revision) DO UPDATE SET locked=EXCLUDED.locked;
 RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER br_capture_version AFTER INSERT OR UPDATE OF revision,locked
ON briefready_projects FOR EACH ROW EXECUTE FUNCTION br_workspace.capture_version();
INSERT INTO br_workspace.versions
 SELECT id,revision,content,locked,updated_at FROM briefready_projects
 ON CONFLICT DO NOTHING;

"""


def connect_db():
    """Return a new connection with encrypted transport and dict-like rows."""
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not configured.")
    # The hosted database requires TLS. The override is useful ONLY for
    # isolated local test databases that do not support TLS.
    sslmode = os.getenv("DATABASE_SSLMODE", "require")
    return psycopg.connect(
        url, sslmode=sslmode, connect_timeout=10, row_factory=dict_row
    )


def initialize_database():
    """Create the schema without deleting or replacing existing projects."""
    with connect_db() as conn:
        conn.execute(SCHEMA)
        conn.execute(Path(__file__).with_name("team_schema.sql").read_text(encoding="utf-8"))


if __name__ == "__main__":
    try:
        initialize_database()
        print("BriefReady project and activity tables are ready.")
    except (psycopg.Error, RuntimeError) as exc:
        # Connection errors may contain infrastructure details.
        print(f"Database initialization failed ({type(exc).__name__}).")
        raise SystemExit(1)
