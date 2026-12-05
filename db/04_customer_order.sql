-- customer_order: Contains orders for phone cases from stock hold to completion or expiry
CREATE TABLE customer_order (
    order_key                   BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id                    VARCHAR(20)     UNIQUE,
    confirmation_number         VARCHAR(12)     UNIQUE,
    access_token_hash           CHAR(64)        NOT NULL UNIQUE,
    status                      VARCHAR(30)     NOT NULL DEFAULT 'awaiting_payment',
    product_id                  BIGINT          NOT NULL REFERENCES case_product (product_id),
    price_at_order              NUMERIC(10, 2)  NOT NULL CHECK (price_at_order > 0),
    customer_name               VARCHAR(100)    NOT NULL,
    customer_email              VARCHAR(254)    NOT NULL,
    customer_phone              VARCHAR(20)     NOT NULL,
    fulfillment_type            VARCHAR(10)     NOT NULL,
    delivery_address            TEXT,
    hold_created_at             TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    paid_at                     TIMESTAMPTZ,
    confirmation_email_sent_at  TIMESTAMPTZ,
    print_completed_at          TIMESTAMPTZ,
    completed_at                TIMESTAMPTZ,
    expired_at                  TIMESTAMPTZ,
    expiry_reason               VARCHAR(30),

    CONSTRAINT customer_order_token_hash_format
        CHECK (access_token_hash ~ '^[0-9a-f]{64}$'),

    CONSTRAINT customer_order_status_valid CHECK (status IN (
        'awaiting_payment', 'paid', 'printing', 'print_failed',
        'ready_for_pickup', 'pickup_unclaimed', 'awaiting_courier',
        'out_for_delivery', 'delivery_failed', 'order_completed', 'order_expired')),

    CONSTRAINT customer_order_fulfillment_valid CHECK (fulfillment_type IN ('pickup', 'delivery')),

    CONSTRAINT customer_order_expiry_reason_valid CHECK (expiry_reason IN (
        'hold_timer_expired', 'payment_attempts_used_up')),

    -- IF delivery is selected, THEN the delivery address must be provided
    CONSTRAINT customer_order_delivery_needs_address CHECK (fulfillment_type <> 'delivery' OR
        delivery_address IS NOT NULL),

    -- IF the order is expired, THEN the expiry time and reason are required
    CONSTRAINT customer_order_expired_needs_reason CHECK (status <> 'order_expired' OR
        (expired_at IS NOT NULL AND expiry_reason IS NOT NULL)),

    -- IF the order has been paid, THEN the payment time, order ID, and confirmation number are required
    CONSTRAINT customer_order_paid_needs_confirmation CHECK (status IN ('awaiting_payment', 'order_expired') OR
        (paid_at IS NOT NULL AND order_id IS NOT NULL AND confirmation_number IS NOT NULL))
);