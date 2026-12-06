BEGIN;

CREATE TABLE IF NOT EXISTS farmers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(20),
  preferred_language VARCHAR(30) NOT NULL DEFAULT 'en',
  state VARCHAR(100),
  district VARCHAR(100),
  village VARCHAR(150),
  latitude NUMERIC(10,7),
  longitude NUMERIC(10,7),
  farm_size_acres NUMERIC(12,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT farmers_latitude_check CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  CONSTRAINT farmers_longitude_check CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  CONSTRAINT farmers_farm_size_check CHECK (farm_size_acres IS NULL OR farm_size_acres >= 0)
);

CREATE TABLE IF NOT EXISTS crops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  local_name VARCHAR(120),
  scientific_name VARCHAR(150),
  category VARCHAR(80),
  variety VARCHAR(120),
  growing_season VARCHAR(80),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mandis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(180) NOT NULL,
  market_code VARCHAR(80),
  state VARCHAR(100) NOT NULL,
  district VARCHAR(100) NOT NULL,
  address TEXT,
  latitude NUMERIC(10,7),
  longitude NUMERIC(10,7),
  pincode VARCHAR(10),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mandis_latitude_check CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  CONSTRAINT mandis_longitude_check CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
);

CREATE TABLE IF NOT EXISTS commodities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crop_id UUID REFERENCES crops(id) ON DELETE RESTRICT,
  name VARCHAR(150) NOT NULL,
  variety VARCHAR(120),
  grade VARCHAR(80),
  standard_unit VARCHAR(30) NOT NULL DEFAULT 'quintal',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS market_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mandi_id UUID NOT NULL REFERENCES mandis(id) ON DELETE RESTRICT,
  commodity_id UUID NOT NULL REFERENCES commodities(id) ON DELETE RESTRICT,
  price_date DATE NOT NULL,
  min_price NUMERIC(14,2),
  max_price NUMERIC(14,2),
  modal_price NUMERIC(14,2) NOT NULL,
  price_unit VARCHAR(30) NOT NULL DEFAULT 'INR/quintal',
  arrivals_quantity NUMERIC(14,3),
  arrivals_unit VARCHAR(30) DEFAULT 'quintal',
  source_name VARCHAR(150) NOT NULL,
  source_record_id VARCHAR(150),
  source_url TEXT,
  verification_status VARCHAR(30) NOT NULL DEFAULT 'pending',
  verified_at TIMESTAMPTZ,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT market_prices_min_check CHECK (min_price IS NULL OR min_price >= 0),
  CONSTRAINT market_prices_max_check CHECK (max_price IS NULL OR max_price >= 0),
  CONSTRAINT market_prices_modal_check CHECK (modal_price >= 0),
  CONSTRAINT market_prices_range_check CHECK (
    min_price IS NULL OR max_price IS NULL OR min_price <= max_price
  ),
  CONSTRAINT market_prices_modal_range_check CHECK (
    (min_price IS NULL OR modal_price >= min_price)
    AND (max_price IS NULL OR modal_price <= max_price)
  ),
  CONSTRAINT market_prices_arrivals_check CHECK (
    arrivals_quantity IS NULL OR arrivals_quantity >= 0
  ),
  CONSTRAINT market_prices_verification_check CHECK (
    verification_status IN ('pending', 'verified', 'rejected')
  )
);

CREATE INDEX IF NOT EXISTS idx_farmers_state_district
ON farmers(state, district);

CREATE INDEX IF NOT EXISTS idx_crops_name
ON crops(name);

CREATE INDEX IF NOT EXISTS idx_mandis_state_district
ON mandis(state, district);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mandis_market_code
ON mandis(market_code)
WHERE market_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_commodities_crop
ON commodities(crop_id);

CREATE INDEX IF NOT EXISTS idx_commodities_name
ON commodities(name);

CREATE INDEX IF NOT EXISTS idx_market_prices_date
ON market_prices(price_date DESC);

CREATE INDEX IF NOT EXISTS idx_market_prices_mandi_date
ON market_prices(mandi_id, price_date DESC);

CREATE INDEX IF NOT EXISTS idx_market_prices_commodity_date
ON market_prices(commodity_id, price_date DESC);

CREATE INDEX IF NOT EXISTS idx_market_prices_verification
ON market_prices(verification_status, price_date DESC);

CREATE TABLE IF NOT EXISTS schema_migrations (
  id VARCHAR(150) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations (id)
VALUES ('001_create_agriculture_core')
ON CONFLICT (id) DO NOTHING;

COMMIT;
