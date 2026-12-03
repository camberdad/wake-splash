-- Wake Splash online leaderboard (Cloudflare D1)
--   npx wrangler d1 execute wakesplash-leaderboard --remote --file=schema.sql

-- one row per career: the id and secret live in the player's save (and its save code), so a career
-- carried to another device keeps its entry; only the secret's SHA-256 is stored
CREATE TABLE IF NOT EXISTS players (
	id TEXT PRIMARY KEY,
	secret TEXT NOT NULL,
	name TEXT NOT NULL,
	number INTEGER NOT NULL DEFAULT 7,
	rank TEXT NOT NULL DEFAULT 'Rookie',
	rep INTEGER NOT NULL DEFAULT 0,
	rating INTEGER NOT NULL DEFAULT 1000,
	peak INTEGER NOT NULL DEFAULT 1000,
	races INTEGER NOT NULL DEFAULT 0,
	wins INTEGER NOT NULL DEFAULT 0,
	podiums INTEGER NOT NULL DEFAULT 0,
	medals INTEGER NOT NULL DEFAULT 0,
	created INTEGER NOT NULL,
	updated INTEGER NOT NULL,
	earned INTEGER NOT NULL DEFAULT 0, -- career earnings ($)
	dist INTEGER NOT NULL DEFAULT 0, -- distance on the water (m)
	deliveries INTEGER NOT NULL DEFAULT 0 -- delivery side jobs done
);
CREATE INDEX IF NOT EXISTS players_rating ON players ( rating DESC, rep DESC );
CREATE INDEX IF NOT EXISTS players_rep ON players ( rep DESC, rating DESC );
CREATE INDEX IF NOT EXISTS players_earned ON players ( earned DESC, rep DESC );
CREATE INDEX IF NOT EXISTS players_dist ON players ( dist DESC, earned DESC );

-- each career's best lap per course layout and class ("bay:pwc-rec", "bay@r:pwc-rec" reversed)
CREATE TABLE IF NOT EXISTS laps (
	track TEXT NOT NULL,
	player TEXT NOT NULL,
	time REAL NOT NULL,
	at INTEGER NOT NULL,
	PRIMARY KEY ( track, player )
);
CREATE INDEX IF NOT EXISTS laps_track ON laps ( track, time );
