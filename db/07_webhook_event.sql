-- webhook event: Every webhook event received from the payment provider; Repeated event IDs are rejected
CREATE TABLE webhook_event (
    event_id        VARCHAR(100)    PRIMARY KEY,
    event_type      VARCHAR(50)     NOT NULL,
    payment_id      BIGINT          REFERENCES payment (payment_id),
    payload         JSONB           NOT NULL,
    received_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    processed_at    TIMESTAMPTZ
);