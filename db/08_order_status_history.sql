-- order_status_history: Stores every status change of every order (NFR7)
CREATE TABLE order_status_history (
    history_id          BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_key           BIGINT          NOT NULL REFERENCES customer_order (order_key),
    from_status         VARCHAR(30),
    to_status           VARCHAR(30)     NOT NULL,
    changed_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    changed_by_type     VARCHAR(10)     NOT NULL,
    changed_by_user_id  VARCHAR(64),
    note                TEXT,

    CONSTRAINT order_status_history_from_valid CHECK (from_status IN (
        'awaiting_payment', 'paid', 'printing', 'print_failed',
        'ready_for_pickup', 'pickup_unclaimed', 'awaiting_courier',
        'out_for_delivery', 'delivery_failed', 'order_completed', 'order_expired')),

    CONSTRAINT order_status_history_to_valid CHECK (to_status IN (
        'awaiting_payment', 'paid', 'printing', 'print_failed',
        'ready_for_pickup', 'pickup_unclaimed', 'awaiting_courier',
        'out_for_delivery', 'delivery_failed', 'order_completed', 'order_expired')),
    
    CONSTRAINT order_status_history_changed_by_valid CHECK (
        changed_by_type IN ('system', 'employee', 'admin')),

    -- IF an employee or admin changed the status, THEN their Cognito user_id is required
    CONSTRAINT order_status_history_person_needs_user_id CHECK (
        changed_by_type = 'system' OR changed_by_user_id IS NOT NULL)
);

-- For fast lookup of one order's history
CREATE INDEX order_status_history_order_key_idx
    ON order_status_history (order_key);