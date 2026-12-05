-- case_product: The cases VClub sells; one row is one slot in the machine (one phone model and one case type)
CREATE TABLE case_product (
    product_id      BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    machine_code    VARCHAR(50)     NOT NULL UNIQUE,
    model_id        BIGINT          NOT NULL REFERENCES phone_model (model_id),
    case_type       VARCHAR(20)     NOT NULL,
    price           NUMERIC(10, 2)  NOT NULL CHECK (price > 0),
    slot_capacity   INT             NOT NULL DEFAULT 7 CHECK (slot_capacity > 0),
    is_supported    BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT case_product_case_type_valid CHECK (case_type IN ('normal', 'magnetic')),

    -- A phone model has at most one Normal and one Magnetic case
    CONSTRAINT case_product_model_case_type_key UNIQUE (model_id, case_type)
);
