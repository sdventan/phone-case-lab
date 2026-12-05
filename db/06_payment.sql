-- payment: Every payment attempt for an order; At most 3 payments per order
CREATE TABLE payment (
    payment_id              BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_key               BIGINT          NOT NULL REFERENCES customer_order (order_key),
    attempt_number          SMALLINT        NOT NULL CHECK (attempt_number BETWEEN 1 AND 3),
    provider                VARCHAR(20)     NOT NULL DEFAULT 'paycools',
    method                  VARCHAR(20)     NOT NULL,
    status                  VARCHAR(20)     NOT NULL DEFAULT 'pending',
    amount                  NUMERIC(10, 2)  NOT NULL CHECK (amount > 0),
    currency                CHAR(3)         NOT NULL DEFAULT 'PHP',
    idempotency_key         UUID            NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    provider_checkout_id    VARCHAR(100)    UNIQUE,
    provider_payment_id     VARCHAR(100)    UNIQUE,
    failure_reason          TEXT,
    submitted_at            TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    completed_at            TIMESTAMPTZ,

    CONSTRAINT payment_one_row_per_attempt UNIQUE (order_key, attempt_number),

    CONSTRAINT payment_status_valid CHECK (status IN ('pending', 'succeeded', 'failed')),

    -- IF the payment succeeds, THEN the provider's payment ID and completion time are required
    CONSTRAINT payment_succeeded_needs_details CHECK (status <> 'succeeded' OR
    (provider_payment_id IS NOT NULL AND completed_at IS NOT NULL))
);

-- Ensure there is at most one successful payment per order to avoid charging twice
CREATE UNIQUE INDEX payment_one_success_per_order
    ON payment (order_key) WHERE status = 'succeeded';