-- Who liked which opening. who is a hash of a random number in the browser and the opening, so likes can't be connected to a person or to each other.
CREATE TABLE IF NOT EXISTS likes (study TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY (study, who)) WITHOUT ROWID;
