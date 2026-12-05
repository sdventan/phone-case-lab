-- inventory: Stock counts for each case product; one row is one machine slot
CREATE TABLE inventory (
    product_id      BIGINT      PRIMARY KEY REFERENCES case_product (product_id),
    units_on_hand   INT         NOT NULL DEFAULT 0 CHECK (units_on_hand >= 0),
    units_held      INT         NOT NULL DEFAULT 0 CHECK (units_held >= 0),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_held_not_above_on_hand CHECK (units_held <= units_on_hand)
);
