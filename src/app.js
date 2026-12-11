// app.js: Has all the web routes that determine what URL runs what code
import express from 'express';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { gate } from './gate.js';
import { listSupportedPhoneModels, getCaseProductStock } from './phoneModels.js';
import { validateOrderInput, createOrderWithHold, getOrderForCustomer } from './orders.js';
import { validateUploadRequest, createDesignUploadUrl, saveDesign } from './designs.js';
import { startPaymentAttempt } from './payments.js';
import { getPaymentMethods } from './paymentMethods.js';
import { verifyPaycoolsSignature, handlePaycoolsCallback } from './webhooks.js';
import { releaseUsedUpOrder } from './expirySweep.js';
import { sendConfirmationEmail } from './email.js';
import { requireStaff } from './auth.js';
import { listStaffOrders, getStaffOrder, STAFF_STATUSES } from './staffOrders.js';
import { validateStatusUpdate, updateOrderStatus } from './orderStatus.js';
import { listInventory, validateAdjustment, adjustInventory } from './inventory.js';

export const app = express();

// The staging password gate and noindex header (does nothing unless GATE_SECRET or NOINDEX is set, which only happens on AWS without CloudFront)
app.use(gate);

// Parse JSON request bodies
app.use(express.json());

if (process.env.SITE_ROOT) {
    // On AWS without CloudFront (Hosting=apigateway in template.yaml), the site built by npm run build:site is bundled next to this
    // code, and it already holds the Cropper.js and font folders. Pages are checked again each time; other files are kept for 5 minutes
    const siteFolder = resolve(process.env.LAMBDA_TASK_ROOT ?? '.', process.env.SITE_ROOT);

    app.use(express.static(siteFolder, {
        extensions: ['html'],
        setHeaders: (res, path) => {
            if (!path.endsWith('.html')) {
                res.setHeader('Cache-Control', 'public, max-age=300');
            }
        }
    }));
} else {
    // Serve the customer pages from public/ on the same address as the API, so the browser needs no CORS
    app.use(express.static(fileURLToPath(new URL('../public', import.meta.url)), { extensions: ['html'] }));

    // Cropper.js (installed with npm) is served from node_modules, so the page does not depend on an outside website
    app.use('/vendor/cropperjs', express.static(fileURLToPath(new URL('../node_modules/cropperjs/dist', import.meta.url))));

    // The two fonts (installed with npm) are served from our own server, so no font request goes to Google
    app.use('/vendor/fonts/outfit', express.static(fileURLToPath(new URL('../node_modules/@fontsource-variable/outfit/files', import.meta.url))));
    app.use('/vendor/fonts/dm-sans', express.static(fileURLToPath(new URL('../node_modules/@fontsource-variable/dm-sans/files', import.meta.url))));
}

// Checks the order key and token and returns the customer's order
// IF a check fails, THEN it sends the error response and returns null
async function findCustomerOrder(req, res) {
    const orderKey = req.params.orderKey;
    const token = req.get('X-Order-Token');

    if (!/^[1-9]\d{0,17}$/.test(orderKey)) {
        res.status(400).json({ error: 'Order key must be a positive whole number.' });

        return null;
    }

    if (!token) {
        res.status(401).json({ error: 'Order token is required.' });

        return null;
    }

    const order = await getOrderForCustomer(orderKey, token);

    if (order === null) {
        res.status(404).json({ error: 'Order not found.' });

        return null;
    }

    return order;
}

// GET /phone-models: Gets the supported phone models, each with its Normal and Magnetic cases, prices, and units available (FR1, FR2)
app.get('/phone-models', async (req, res) => {
    try {
        const models = await listSupportedPhoneModels();
        res.json(models);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not load phone models.' });
    }
});

// GET /case-products/:id/stock: Checks the stock of a chosen case before the hold is created (FR2, FR11)
app.get('/case-products/:id/stock', async (req, res) => {
    const productId = req.params.id;

    // Ensure the product ID is a positive whole number
    if (!/^[1-9]\d{0,17}$/.test(productId)) {
        return res.status(400).json({ error: 'Product ID must be a positive whole number.' });
    }

    try {
        const product = await getCaseProductStock(productId);

        if (product === null) {
            return res.status(404).json({ error: 'Case not found.'});
        }

        res.json({...product, in_stock: product.units_available > 0 });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not check stock.' });
    }
});

// GET /orders/:orderKey: Gets the customer's order proven by the order token
app.get('/orders/:orderKey', async (req, res) => {
    const orderKey = req.params.orderKey;
    const token = req.get('X-Order-Token');

    if (!/^[1-9]\d{0,17}$/.test(orderKey)) {
        return res.status(400).json({ error: 'Order key must be a positive whole number.' });
    }

    if (!token) {
        return res.status(401).json({ error: 'Order token is required.' });
    }

    try {
        const order = await getOrderForCustomer(orderKey, token);

        if (order === null) {
            return res.status(404).json({ error: 'Order not found.' });
        }

        res.json(order);

    } catch(err) {
        console.error(err);
        res.status(500).json({ error: 'Could not load the order.' });
    }
});

// POST /orders: Creates an order and holds one of the chosen case for 15 minutes (FR8, FR9, FR11)
app.post('/orders', async (req, res) => {
    const { errors, order } = validateOrderInput(req.body ?? {});
    
    if (errors.length > 0) {
        return res.status(400).json({ errors });
    }

    try {
        const outcome = await createOrderWithHold(order);

        if (outcome.result === 'not_found') {
            return res.status(404).json({ error: 'Case not found.' });
        }

        if (outcome.result === 'out_of_stock') {
            return res.status(409).json({ error: 'Sorry, this case just sold out. Please choose another case or phone.' });
        }

        res.status(201).json(outcome.order);

    } catch(err) {
        console.error(err);
        res.status(500).json({ error: 'Could not create the order.' });
    }
});

// POST /orders/:orderKey/design/upload-url: Makes a 5 minute link a customer can upload their design to S3 (FR6)
app.post('/orders/:orderKey/design/upload-url', async (req, res) => {
    try {
        const order = await findCustomerOrder(req, res);

        if (order === null) {
            return;
        }

        const { errors, upload } = validateUploadRequest(req.body ?? {});

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const outcome = await createDesignUploadUrl(order, upload);

        if (outcome.result === 'order_not_open') {
            return res.status(409).json({ error: 'This order can no longer be changed.' });
        }

        if (outcome.result === 'design_exists') {
            return res.status(409).json({ error: 'This order already has a design.' });
        }

        res.json({
            upload_url: outcome.uploadUrl,
            s3_key: outcome.s3Key,
            expires_in_seconds: outcome.expiresInSeconds
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not create the upload link.' });
    }
});

// POST /orders/:orderKey/design: checks the uploaded file and saves the design (FR6, BR4)
app.post('/orders/:orderKey/design', async (req, res) => {
    try {
        const order = await findCustomerOrder(req, res);

        if (order === null) {
            return;
        }

        const body = req.body ?? {};
        const outcome = await saveDesign(order, body.s3_key, body.crop_settings);

        if (outcome.result === 'invalid') {
            return res.status(400).json({ errors: outcome.errors });
        }

        if (outcome.result === 'not_uploaded') {
            return res.status(400).json({ error: 'The file has not been uploaded yet.' });
        }

        if (outcome.result === 'order_not_open') {
            return res.status(409).json({ error: 'This order can no longer be changed.' });
        }

        if (outcome.result === 'design_exists') {
            return res.status(409).json({ error: 'This order already has a design.' });
        }

        res.status(201).json(outcome.design);
    
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not save the design.' });
    }
});

// GET /payment-methods: The payment types the customer can choose in Form 4 (FR7, FR12)
app.get('/payment-methods', async (req, res) => {
    try {
        const methods = await getPaymentMethods();
        res.json({ methods });

    } catch (err) {
        console.error(`Could not load payment methods: ${err.message}`);
        res.status(503).json({ error: 'The payment service is not available right now. Please try again in a moment.' });
    }
});

// GET /support: The support contact shown on the payment pages (FR18)
app.get('/support', (req, res) => {
    res.json({ email: process.env.SUPPORT_EMAIL ?? null, phone: process.env.SUPPORT_PHONE || null });
});

// GET /console-config: The public sign-in settings the staff pages need (the Cognito domain and app client ID are not secret)
app.get('/console-config', (req, res) => {
    res.json({
        cognitoDomain: process.env.COGNITO_DOMAIN ?? null,
        clientId: process.env.COGNITO_CLIENT_ID ?? null
    });
});

// POST /orders/:orderKey/release: Ends an order whose 3 payment attempts are used, so its case goes back into stock now
// instead of when the 15-minute hold ends (the customer is starting a new order). An open checkout is closed safely first.
app.post('/orders/:orderKey/release', async (req, res) => {
    try {
        const order = await findCustomerOrder(req, res);

        if (order === null) {
            return;
        }

        const result = await releaseUsedUpOrder(order.order_key);

        if (result === 'expired') {
            return res.json({ result: 'released' });
        }

        // PayCools shows the last attempt was paid after all: the order is now confirmed
        if (result === 'reconciled') {
            return res.json({ result: 'paid' });
        }

        if (result === 'tries_left') {
            return res.status(409).json({ error: 'You still have payment tries left.' });
        }

        if (result === 'paid_waiting') {
            return res.status(409).json({ error: 'Your payment was received and is being confirmed.' });
        }

        if (result === 'provider_unavailable') {
            return res.status(503).json({ error: 'The payment service is not available right now. Please try again in a moment.' });
        }

        // Already paid, already expired, or being changed at this moment
        res.status(409).json({ error: 'This order can no longer be changed.' });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not release the order.' });
    }
});

// POST /orders/:orderKey/payment: Starts a new payment attempt and returns the PayCools checkout link (FR7, FR13, BR3)
app.post('/orders/:orderKey/payment', async (req, res) => {
    try {
        const order = await findCustomerOrder(req, res);

        if (order === null) {
            return;
        }

        // The customer must choose one of the payment types PayCools offers right now (FR7)
        const channelType = req.body?.channel_type;
        let methods;

        try {
            methods = await getPaymentMethods();
        } catch {
            return res.status(503).json({ error: 'The payment service is not available right now. Please try again in a moment.' });
        }

        if (!methods.some((method) => method.type === channelType)) {
            return res.status(400).json({ error: 'Please choose a payment method.' });
        }

        const outcome = await startPaymentAttempt(order.order_key, channelType);

        if (outcome.result === 'order_not_open') {
            return res.status(409).json({ error: 'This order can no longer be paid.' });
        }

        if (outcome.result === 'no_design') {
            return res.status(409).json({ error: 'Please save your design before paying.' });
        }

        if (outcome.result === 'attempts_used_up') {
            return res.status(409).json({ error: 'All 3 payment attempts have been used.' });
        }

        if (outcome.result === 'payment_in_progress') {
            return res.status(409).json({ error: 'Your payment was received and is being confirmed.' });
        }

        if (outcome.result === 'provider_unavailable') {
            return res.status(503).json({ error: 'The payment service is not available right now. Please try again in a moment.' });
        }

        res.status(201).json(outcome.payment);
    
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not start the payment.' });
    }
});

// POST /webhooks/paycools: Receives PayCools payment callbacks, verifies them, and marks paid orders (FR14, FR15, NFR1)
app.post('/webhooks/paycools', async (req, res) => {
    if (!verifyPaycoolsSignature(req.body)) {
        console.warn('PayCools callback rejected: invalid signature.');
        return res.status(401).json({ code: 401, msg: 'Invalid signature.' });
    }

    try {
        const outcome = await handlePaycoolsCallback(req.body);
        console.log(`PayCools callback: ${req.body.eventName} -> ${outcome.result}`);

        if (outcome.result === 'invalid') {
            return res.status(400).json({ code: 400, msg: 'Invalid callback.' });
        }

        // Answer 200 for every handled result so PayCools stops retrying
        // VERIFY the exact reply PayCools expects; the docs show code, msg, and data
        res.status(200).json({ code: 1000, msg: 'success', data: {} });

        // Send the email after answering PayCools so a slow or failed email never delays or undoes the payment (NFR4)
        if (outcome.result === 'paid') {
            await sendConfirmationEmail(outcome.orderKey);
        }

    } catch (err) {
        // A 500 makes PayCools retry
        console.error(err);
        res.status(500).json({ code: 500, msg: 'Could not process the callback.' });
    }
});

// GET /staff/me: Shows who is signed in and their role (FR26, BR2)
app.get('/staff/me', requireStaff(['employee', 'admin']), (req, res) => {
    res.json(req.staff);
});

// GET /staff/orders: The employee order queue, or every order with one status (FR19, FR24, BR2)
app.get('/staff/orders', requireStaff(['employee', 'admin']), async (req, res) => {
    const status = req.query.status;

    if (status !== undefined && !STAFF_STATUSES.includes(status)) {
        return res.status(400).json({ error: `status must be one of: ${STAFF_STATUSES.join(', ')}.` });
    }

    try {
        const orders = await listStaffOrders(status);
        res.json(orders);

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not load the order queue.' });
    }
});

// GET /staff/orders/:orderKey: One order with its customer details, design download link, and status history (FR19, FR24, BR2)
app.get('/staff/orders/:orderKey', requireStaff(['employee', 'admin']), async (req, res) => {
    const orderKey = req.params.orderKey;

    if (!/^[1-9]\d{0,17}$/.test(orderKey)) {
        return res.status(400).json({ error: 'Order key must be a positive whole number.' });
    }

    try {
        const order = await getStaffOrder(orderKey);

        if (order === null) {
            return res.status(404).json({ error: 'Order not found.' });
        }

        res.json(order);

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not load the order.' });
    }
});

// POST /staff/orders/:orderKey/status: Moves an order to its next status and records who did it (FR20, FR21, FR23, BR15)
app.post('/staff/orders/:orderKey/status', requireStaff(['employee', 'admin']), async (req, res) => {
    const orderKey = req.params.orderKey;

    if (!/^[1-9]\d{0,17}$/.test(orderKey)) {
        return res.status(400).json({ error: 'Order key must be a positive whole number.' });
    }

    const { errors, update } = validateStatusUpdate(req.body ?? {});

    if (errors.length > 0) {
        return res.status(400).json({ errors });
    }

    try {
        const outcome = await updateOrderStatus(orderKey, update, req.staff);

        if (outcome.result === 'not_found') {
            return res.status(404).json({ error: 'Order not found.' });
        }

        if (outcome.result === 'not_allowed') {
            return res.status(409).json({
                error: `This order is ${outcome.currentStatus} and cannot move to ${update.toStatus}.`,
                allowed_next: outcome.allowed
            });
        }

        res.json(outcome.order);

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not update the order status.' });
    }
});

// GET /staff/inventory: Stock counts for every machine slot (FR25, FR26)
app.get('/staff/inventory', requireStaff(['employee', 'admin']), async (req, res) => {
    try {
        const inventory = await listInventory();
        res.json(inventory);

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not load the inventory.' });
    }
});

// POST /staff/inventory/:productId/adjust: Adds or removes units in one machine slot; admin only (FR25, BR17)
app.post('/staff/inventory/:productId/adjust', requireStaff(['admin']), async (req, res) => {
    const productId = req.params.productId;

    if (!/^[1-9]\d{0,17}$/.test(productId)) {
        return res.status(400).json({ error: 'Product ID must be a positive whole number.' });
    }

    const { errors, adjustment } = validateAdjustment(req.body ?? {});

    if (errors.length > 0) {
        return res.status(400).json({ errors });
    }

    try {
        const outcome = await adjustInventory(productId, adjustment, req.staff);

        if (outcome.result === 'not_found') {
            return res.status(404).json({ error: 'Case not found.' });
        }

        if (outcome.result === 'below_held') {
            return res.status(409).json({
                error: `Stock cannot go below the ${outcome.current.units_held} unit(s) held for orders awaiting payment.`,
                ...outcome.current
            });
        }

        if (outcome.result === 'above_capacity') {
            return res.status(409).json({
                error: `This slot holds at most ${outcome.current.slot_capacity} cases.`,
                ...outcome.current
            });
        }

        res.json(outcome.inventory);

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Could not update the inventory.' });
    }
});