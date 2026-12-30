CREATE TABLE IF NOT EXISTS members (
    handle VARCHAR(24) PRIMARY KEY,
    salt BYTEA NOT NULL,
    verifier BYTEA NOT NULL
);
CREATE TABLE IF NOT EXISTS listings (
    id UUID PRIMARY KEY,
    owner_name VARCHAR(24) NOT NULL REFERENCES members(handle),
    title VARCHAR(100) NOT NULL,
    city VARCHAR(60) NOT NULL,
    mode VARCHAR(10) NOT NULL CHECK (mode IN ('BUY','SWAP','BOTH')),
    price BIGINT,
    available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CHECK ((mode='SWAP' AND price IS NULL) OR
           (mode IN ('BUY','BOTH') AND price IS NOT NULL AND price BETWEEN 1 AND 100000000))
);
CREATE INDEX IF NOT EXISTS catalog_order ON listings(available,created_at DESC);
CREATE TABLE IF NOT EXISTS offers (
    id UUID PRIMARY KEY,
    target UUID NOT NULL REFERENCES listings(id),
    offered UUID REFERENCES listings(id),
    buyer VARCHAR(24) NOT NULL REFERENCES members(handle),
    seller VARCHAR(24) NOT NULL REFERENCES members(handle),
    status VARCHAR(10) NOT NULL CHECK (status IN ('OPEN','ACCEPTED','CLOSED','DECLINED','WITHDRAWN')),
    revision INTEGER NOT NULL,
    CHECK (buyer<>seller AND (offered IS NULL OR offered<>target))
);
CREATE INDEX IF NOT EXISTS by_target ON offers(target,status);
CREATE INDEX IF NOT EXISTS by_offered ON offers(offered,status);
CREATE TABLE IF NOT EXISTS terms (
    offer_id UUID REFERENCES offers(id),
    revision INTEGER NOT NULL,
    author VARCHAR(24) NOT NULL REFERENCES members(handle),
    buyer_pays BIGINT NOT NULL CHECK (buyer_pays BETWEEN -100000000 AND 100000000),
    PRIMARY KEY (offer_id,revision)
);
CREATE TABLE IF NOT EXISTS reservations (
    listing_id UUID PRIMARY KEY REFERENCES listings(id),
    offer_id UUID NOT NULL REFERENCES offers(id)
);
