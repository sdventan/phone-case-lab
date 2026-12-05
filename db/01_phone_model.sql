-- phone_model: Phone models the machine has case slots for
-- model_name is the full name customers see ("Galaxy S24", "Honor 200"); brand groups them on the order page
CREATE TABLE phone_model (
    model_id        BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    brand           VARCHAR(50)     NOT NULL,
    model_name      VARCHAR(100)    NOT NULL,
    series          VARCHAR(50)     NOT NULL,
    sort_order      INT             NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    drawing_key     VARCHAR(50)     NOT NULL,
    is_supported    BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT phone_model_brand_model_name_key UNIQUE (brand, model_name),
    CONSTRAINT phone_model_drawing_key_key UNIQUE (drawing_key),

    -- The drawing key is also a file name in public/images/cases/, so only lowercase letters, numbers, and dashes
    CONSTRAINT phone_model_drawing_key_format CHECK (drawing_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
