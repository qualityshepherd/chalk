-- what the browser sent with a page view, boiled down (browserSignals):
-- fetch mode, language, tls and the like. json, so a signal can be added
-- without another migration
ALTER TABLE hits ADD COLUMN signals TEXT;
