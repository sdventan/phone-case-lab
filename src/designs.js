// designs.js: Pre-signed upload links for design files, and checking and saving uploaded designs (FR6, BR4)
import { randomUUID } from 'node:crypto';
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { imageSize } from 'image-size';
import { pool } from './db.js';
import { s3, BUCKET } from './s3.js';

// Set the max file bytes to 10 MB
const MAX_FILE_BYTES = 10 * 1024 * 1024;

// Set 5 minutes as the max time an upload link works for
const UPLOAD_URL_SECONDS = 5 * 60;

// Set the allowed content types for uploading and the file extension for each
const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg' };

// Maps the type image-size detects to its content type
const DETECTED_TYPES = { png: 'image/png', jpg: 'image/jpeg' };

// Sets the only kind of S3 key the server can give
// designs/<order_key>/<uuid>.png or .jpg
const S3_KEY_PATTERN = /^designs\/\d+\/[0-9a-f-]{36}\.(png|jpg)$/;

// Checks the file the customer will upload
// Returns { errors, upload }
export function validateUploadRequest(body) {
    const errors = [];
    const upload = {
        contentType: body.content_type,
        fileSizeBytes: body.file_size_bytes
    };

    if (!Object.keys(EXTENSIONS).includes(upload.contentType)) {
        errors.push("content_type must be 'image/png' or 'image/jpeg'.");
    }

    if (!Number.isInteger(upload.fileSizeBytes) || upload.fileSizeBytes <= 0 || upload.fileSizeBytes > MAX_FILE_BYTES) {
        errors.push('file_size_bytes must be a whole number from 1 to 10485760 (10 MB).');
    }

    return { errors, upload };
}

// Creates a temporary link the browser will use to upload the design to the S3 bucket
// Returns { result: 'ok', uploadUrl, s3Key, expiresInSeconds }, { result: 'order_not_open' }, or { result: 'design_exists' }
export async function createDesignUploadUrl(order, upload) {
    if (order.status !== 'awaiting_payment' || order.hold_expires_at <= new Date()) {
        return { result: 'order_not_open' };
    }

    const existing = await pool.query('SELECT 1 FROM design WHERE order_key = $1', [order.order_key]);

    if (existing.rows.length > 0) {
        return { result: 'design_exists' };
    }

    const s3Key = `designs/${order.order_key}/${randomUUID()}.${EXTENSIONS[upload.contentType]}`;

    const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({
        Bucket: BUCKET,
        Key: s3Key,
        ContentType: upload.contentType
    }), { expiresIn: UPLOAD_URL_SECONDS, signableHeaders: new Set(['content-type']) });

    return { result: 'ok', uploadUrl, s3Key, expiresInSeconds: UPLOAD_URL_SECONDS };
}

// Checks the uploaded file in S3 and saves the design row
// Returns { result: 'saved', design }, { result: 'invalid', errors }, { result: 'not_uploaded' }, { result: 'order_not_open' }, or { result: 'design_exists' }
export async function saveDesign(order, s3Key, cropSettings) {
    // The key must have the pattern only this server can give out for this order
    if (typeof s3Key !== 'string' || !S3_KEY_PATTERN.test(s3Key) || !s3Key.startsWith(`designs/${order.order_key}/`)) {
        return { result: 'invalid', errors: ['s3_key is not valid for this order.'] };
    }

    if (cropSettings !== undefined && (cropSettings === null || typeof cropSettings !== 'object' || Array.isArray(cropSettings))) {
        return { result: 'invalid', errors: ['crop_settings must be an object.'] };
    }

    // Download the file from S3 to prove it was uploaded
    let bytes;

    try {
        const object = await s3.send(new GetObjectCommand( {
            Bucket: BUCKET,
            Key: s3Key
        }));

        if (object.ContentLength > MAX_FILE_BYTES) {
            await deleteDesignFile(s3Key);
            return { result: 'invalid', errors: ['The file is larger than 10 MB.'] };
        }

        bytes = await object.Body.transformToByteArray();

    } catch (err) {
        if (err.name === 'NoSuchKey') {
            return { result: 'not_uploaded' };
        }
        throw err;
    }

    // Read the real type and size from the file, not what the browser says
    let image = null;

    try {
        image = imageSize(bytes);

    } catch {
        image = null;
    }

    const contentType = image ? DETECTED_TYPES[image.type]: undefined;
    const errors = [];

    if (!contentType) {
        errors.push('The file must be a PNG or JPEG image.');
    } else if (Math.min(image.width, image.height) < 720 || Math.max(image.width, image.height) < 1280) {
        errors.push('The image must be at least 1280 x 720 pixels (HD).');
    }

    if (errors.length > 0) {
        await deleteDesignFile(s3Key);
        return { result: 'invalid', errors };
    }

    // Save the design row and recheck the order inside the transaction
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Lock the order and make sure the timer on the transaction hasn't expired
        const orderResult = await client.query(`
            SELECT 1 FROM customer_order
            WHERE order_key = $1 AND status = 'awaiting_payment' AND hold_created_at + INTERVAL '15 minutes' > NOW()
            FOR UPDATE
        `, [order.order_key]);

        if (orderResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return { result: 'order_not_open' };
        }

        // There must be only one design per order, so nothing is inserted if a design already exists in the order (BR4)
        const designResult = await client.query(`
            INSERT INTO design (order_key, s3_key, content_type, file_size_bytes, width_px, height_px, crop_settings)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (order_key) DO NOTHING
            RETURNING design_id, s3_key, content_type, file_size_bytes, width_px, height_px, uploaded_at
        `, [order.order_key, s3Key, contentType, bytes.length, image.width, image.height, cropSettings ?? null]);

        if (designResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return { result: 'design_exists' };
        }

        await client.query('COMMIT');
        return { result: 'saved', design: designResult.rows[0] };

    } catch (err) {
        await client.query('ROLLBACK');
        throw err;

    } finally {
        client.release();
    }
}

// Remove rejected files from S3
async function deleteDesignFile(s3Key) {
    await s3.send(new DeleteObjectCommand({
        Bucket: BUCKET,
        Key: s3Key
    }));
}
