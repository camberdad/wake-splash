-- v1.6: career earnings, distance on the water and deliveries on the board (for the existing database;
-- schema.sql has them for a new one)
--   npx wrangler d1 execute wakesplash-leaderboard --remote --file=migrations/0002_earnings.sql
ALTER TABLE players ADD COLUMN earned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN dist INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN deliveries INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS players_earned ON players ( earned DESC, rep DESC );
CREATE INDEX IF NOT EXISTS players_dist ON players ( dist DESC, earned DESC );
