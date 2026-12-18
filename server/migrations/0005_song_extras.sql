-- A published song's description, whether it is on its publisher's page, and its place in that page's order.
-- The description is the publisher's own words about the song, at most 280 characters. A song with no
-- position comes after those that have one, newest first.
ALTER TABLE songs ADD COLUMN description TEXT;
ALTER TABLE songs ADD COLUMN listed INTEGER NOT NULL DEFAULT 1;
ALTER TABLE songs ADD COLUMN position INTEGER;
