BEGIN;

-- ==========================================
-- 1. CROPS
-- ==========================================

INSERT INTO crops (name, category, is_active)
SELECT v.name, v.category, TRUE
FROM (VALUES
  ('Arecanut', 'Plantation'),
  ('Paddy', 'Cereal'),
  ('Coffee', 'Plantation'),
  ('Black Pepper', 'Spice'),
  ('Coconut', 'Plantation'),
  ('Maize', 'Cereal'),
  ('Finger Millet', 'Cereal'),
  ('Ginger', 'Spice')
) AS v(name, category)
WHERE NOT EXISTS (
  SELECT 1
  FROM crops c
  WHERE LOWER(c.name) = LOWER(v.name)
);

-- ==========================================
-- 2. COMMODITIES
-- ==========================================

INSERT INTO commodities (
  crop_id, name, standard_unit, is_active
)
SELECT c.id, v.name, 'quintal', TRUE
FROM (VALUES
  ('Arecanut'),
  ('Paddy'),
  ('Coffee'),
  ('Black Pepper'),
  ('Coconut'),
  ('Maize'),
  ('Finger Millet'),
  ('Ginger')
) AS v(name)
JOIN crops c
  ON LOWER(c.name) = LOWER(v.name)
WHERE NOT EXISTS (
  SELECT 1
  FROM commodities existing
  WHERE existing.crop_id = c.id
    AND LOWER(existing.name) = LOWER(v.name)
    AND existing.variety IS NULL
    AND existing.grade IS NULL
    AND existing.standard_unit = 'quintal'
);

-- ==========================================
-- 3. SHIVAMOGGA DISTRICT APMC MARKETS
-- ==========================================

INSERT INTO mandis (
  name, state, district, address, is_active
)
SELECT
  v.name,
  'Karnataka',
  'Shivamogga',
  v.address,
  TRUE
FROM (VALUES
  ('Shivamogga APMC', 'APMC Yard, Sagara Road, Shivamogga'),
  ('Thirthahalli APMC', 'APMC Yard, Agumbe Road, Thirthahalli'),
  ('Sagar APMC', 'APMC Yard, Eli Road, Sagar'),
  ('Bhadravathi APMC', 'APMC Yard, C.N. Road, Bhadravathi'),
  ('Shikaripura APMC', 'APMC Yard, S.S. Road, Shikaripura'),
  ('Hosanagar APMC', 'APMC Yard, Mavinakoppa, Hosanagar'),
  ('Soraba APMC', 'APMC Yard, Sagara Road, Soraba')
) AS v(name, address)
WHERE NOT EXISTS (
  SELECT 1
  FROM mandis m
  WHERE LOWER(m.name) = LOWER(v.name)
    AND LOWER(m.state) = LOWER('Karnataka')
    AND LOWER(m.district) = LOWER('Shivamogga')
);

COMMIT;
