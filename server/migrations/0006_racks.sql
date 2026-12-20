-- Racks from Discobot Rack (docs/RACK_API.md), kept as projects are but in tables of their own, so that
-- neither can appear in an answer about the other. A deleted rack keeps its row, with no data.
CREATE TABLE racks (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  revision INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (owner_id, id)
);

-- Racks an account has shared with other accounts, as project_shares is for projects.
CREATE TABLE rack_shares (
  owner_id TEXT NOT NULL,
  rack_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, rack_id, member_id)
);
CREATE INDEX rack_shares_member ON rack_shares (member_id);
