-- Early Riser's books. Safe to run every time the shop starts.

CREATE TABLE IF NOT EXISTS loaves (
  name  text PRIMARY KEY,
  shape text NOT NULL,
  shelf int  NOT NULL
);
INSERT INTO loaves VALUES
  ('Sourdough', 'round', 1), ('Baguette', 'long', 2), ('Seeded rye', 'tin', 3),
  ('Croissant', 'curl', 4), ('Cinnamon bun', 'swirl', 5), ('White tin', 'tall', 6)
ON CONFLICT DO NOTHING;

-- The printed price list. The next one is due in the spring.
CREATE TABLE IF NOT EXISTS prices (
  loaf       text NOT NULL REFERENCES loaves,
  cents      int  NOT NULL,
  valid_from date NOT NULL,
  valid_to   date NOT NULL,
  PRIMARY KEY (loaf, valid_from)
);
INSERT INTO prices VALUES
  ('Sourdough', 780, '2026-01-01', '2027-03-31'), ('Baguette', 350, '2026-01-01', '2027-03-31'),
  ('Seeded rye', 820, '2026-01-01', '2027-03-31'), ('Croissant', 425, '2026-01-01', '2027-03-31'),
  ('Cinnamon bun', 475, '2026-01-01', '2027-03-31'), ('White tin', 640, '2026-01-01', '2027-03-31')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS offers (
  name    text PRIMARY KEY,
  ends_on date NOT NULL
);
INSERT INTO offers VALUES ('New Year sale', '2027-01-10') ON CONFLICT DO NOTHING;

-- How many loaves went each day, to compare with this day last year.
CREATE TABLE IF NOT EXISTS sold (
  day    date PRIMARY KEY,
  loaves int NOT NULL
);
INSERT INTO sold SELECT d::date, 140 + (extract(doy FROM d)::int * 37) % 90
  FROM generate_series('2025-12-01'::date, '2026-12-31'::date, '1 day') d
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS orders (
  id        serial PRIMARY KEY,
  loaf      text    NOT NULL REFERENCES loaves,
  placed_at integer NOT NULL -- seconds since 1970
);
