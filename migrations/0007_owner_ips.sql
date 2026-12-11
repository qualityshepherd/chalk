-- where you open chalk from: hashed like every other ip, kept 30 days, so
-- your own visits come out of the counts
CREATE TABLE owner_ips (
  ip_hash TEXT PRIMARY KEY,
  last_seen INTEGER NOT NULL
);
