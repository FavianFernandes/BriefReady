ALTER TABLE briefready_activity ADD COLUMN IF NOT EXISTS person TEXT;
ALTER TABLE briefready_activity ADD COLUMN IF NOT EXISTS author_id TEXT;
ALTER TABLE briefready_activity ADD COLUMN IF NOT EXISTS delta JSONB NOT NULL DEFAULT '[]';
CREATE TABLE IF NOT EXISTS br_workspace.read_by (
 project_id UUID REFERENCES briefready_projects ON DELETE CASCADE, reader TEXT,
 event BIGINT NOT NULL, PRIMARY KEY(project_id,reader));
CREATE TABLE IF NOT EXISTS br_workspace.discussion (
 id BIGSERIAL PRIMARY KEY, project_id UUID REFERENCES briefready_projects ON DELETE CASCADE,
 revision INT NOT NULL, requirement TEXT NOT NULL, role TEXT NOT NULL,
 person TEXT NOT NULL, message TEXT NOT NULL, parent BIGINT, status TEXT,
 resolution TEXT, created_at TIMESTAMPTZ DEFAULT NOW());
CREATE INDEX IF NOT EXISTS br_discussion_project ON br_workspace.discussion(project_id,id);
CREATE TABLE IF NOT EXISTS br_workspace.documents (
 id UUID PRIMARY KEY, project_id UUID REFERENCES briefready_projects ON DELETE CASCADE,
 filename TEXT NOT NULL, data BYTEA NOT NULL, role TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW());
CREATE INDEX IF NOT EXISTS br_docs_project ON br_workspace.documents(project_id);
ALTER TABLE br_workspace.links ADD COLUMN IF NOT EXISTS required BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS br_workspace.signatures (
 link_id UUID REFERENCES br_workspace.links ON DELETE CASCADE,
 revision INT, person TEXT NOT NULL, signed_at TIMESTAMPTZ DEFAULT NOW(), PRIMARY KEY(link_id,revision));
CREATE TABLE IF NOT EXISTS br_workspace.accounts (
 id UUID PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS br_workspace.sessions (
 digest TEXT PRIMARY KEY, account_id UUID REFERENCES br_workspace.accounts ON DELETE CASCADE,
 expires TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS br_workspace.bookmarks (
 account_id UUID REFERENCES br_workspace.accounts ON DELETE CASCADE, project_id UUID REFERENCES briefready_projects ON DELETE CASCADE,
 owner_digest TEXT NOT NULL, PRIMARY KEY(account_id,project_id));
CREATE TABLE IF NOT EXISTS br_workspace.subscriptions (
 project_id UUID REFERENCES briefready_projects ON DELETE CASCADE, reader TEXT, credential TEXT NOT NULL,
 email TEXT, push JSONB, PRIMARY KEY(project_id,reader));
