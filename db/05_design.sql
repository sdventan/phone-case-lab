-- design: The customer's cropped design stored in an S3 bucket; One row is one design
CREATE TABLE design (
    design_id       BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_key       BIGINT          NOT NULL UNIQUE REFERENCES customer_order (order_key),
    s3_key          VARCHAR(255)    NOT NULL UNIQUE,
    content_type    VARCHAR(30)     NOT NULL,
    file_size_bytes INT             NOT NULL,
    width_px        INT             NOT NULL,
    height_px       INT             NOT NULL,
    crop_settings   JSONB,
    uploaded_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT design_content_type_valid CHECK (content_type IN ('image/png', 'image/jpeg')),

    CONSTRAINT design_file_size_valid CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),

    -- The uploaded image must be HD minimum in either orientation: short side >= 720, long side >= 1280
    CONSTRAINT design_resolution_hd CHECK (
        LEAST(width_px, height_px) >= 720 AND GREATEST(width_px, height_px) >= 1280)
);