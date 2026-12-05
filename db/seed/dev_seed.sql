-- dev_seed.sql: Sample stock for local development only (run after catalog.sql)
-- It gives the slots a mix of full, low, and empty stock, so every badge on the order page can be tested

-- 0 to 7 units in each slot, spread by product ID (about 1 in 8 slots is empty, and some show "Only 1 Left" or "Only 2 Left")
UPDATE inventory
SET units_on_hand = (product_id * 3) % 8, updated_at = NOW();

-- The Galaxy S24 Normal case is sold out, to test the "Sold Out" badge and the 409 when the last unit is taken
UPDATE inventory i
SET units_on_hand = 0
FROM case_product c
WHERE c.product_id = i.product_id AND c.machine_code = 'samsung-s24-c';

-- The iPhone 17 Normal case has 1 unit, to test two customers trying to hold the last case
UPDATE inventory i
SET units_on_hand = 1
FROM case_product c
WHERE c.product_id = i.product_id AND c.machine_code = 'iPhone17-c';

-- The iPhone Air Magnetic slot has no inventory row at all, to test a product added before its first stock
DELETE FROM inventory i
USING case_product c
WHERE c.product_id = i.product_id AND c.machine_code = 'iPhone17air-d';
