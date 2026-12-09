CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'buyer',
  avatar_color TEXT NOT NULL DEFAULT '#28A3B3',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  mls_number TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'sold')),
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  neighbourhood TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  property_type TEXT NOT NULL,
  list_price INTEGER NOT NULL,
  sold_price INTEGER,
  beds NUMERIC(3,1) NOT NULL,
  baths NUMERIC(3,1) NOT NULL,
  parking INTEGER NOT NULL DEFAULT 0,
  sqft INTEGER,
  lot_size TEXT,
  taxes INTEGER,
  maintenance_fee INTEGER,
  days_on_market INTEGER NOT NULL DEFAULT 0,
  listed_at DATE NOT NULL,
  sold_at DATE,
  description TEXT NOT NULL,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  sigma_estimate INTEGER,
  estimate_low INTEGER,
  estimate_high INTEGER,
  rental_estimate INTEGER,
  price_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  schools JSONB NOT NULL DEFAULT '[]'::jsonb,
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  comparables JSONB NOT NULL DEFAULT '[]'::jsonb,
  brokerage TEXT,
  agent_name TEXT,
  year_built INTEGER,
  style TEXT,
  basement TEXT,
  heating TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_events (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  listing_id TEXT REFERENCES listings(id),
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  dwell_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_user_created ON activity_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_listing_created ON activity_events(listing_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_type ON activity_events(event_type);

CREATE TABLE IF NOT EXISTS favourites (
  user_id TEXT NOT NULL REFERENCES users(id),
  listing_id TEXT NOT NULL REFERENCES listings(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  listing_id TEXT NOT NULL REFERENCES listings(id),
  preferred_times TEXT NOT NULL,
  notes TEXT,
  contact_phone TEXT,
  contact_email TEXT,
  status TEXT NOT NULL DEFAULT 'requested',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buyer_reports (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL REFERENCES appointments(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  listing_id TEXT NOT NULL REFERENCES listings(id),
  report_json JSONB NOT NULL,
  model TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_reports (
  id TEXT PRIMARY KEY,
  address_query TEXT NOT NULL,
  listing_id TEXT REFERENCES listings(id),
  report_json JSONB NOT NULL,
  model TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
