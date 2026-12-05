// check-paycools.js: Confirms the app can create, look up, and close a checkout in the PayCools UAT environment
// Run with --keep to leave the checkout open so you can look at the checkout page
import { createCheckout, queryCheckout, closeCheckout, pesosToCentavos, PaycoolsError } from '../src/paycools.js';

const keepOpen = process.argv.includes('--keep');

// Letters and numbers only, 1-32 characters, and different every run because PayCools rejects a repeated mchOrderId
const mchOrderId = `CHECK${Date.now()}`;

try {
    const checkout = await createCheckout({
        mchOrderId,
        amountCentavos: pesosToCentavos('599.00'),
        itemName: 'Connection check',
        sku: 'CHECK',
        customer: { name: 'Connection Check', email: 'test@example.com', mobile: '09123456789' },
        expireSeconds: 15 * 60,
        // Nothing is paid in this check, so no notification is sent
        notifyUrl: process.env.PAYCOOLS_NOTIFY_URL || 'https://example.com/paycools-check',
        redirectUrl: `${process.env.PAYMENT_RETURN_URL}/success`
    });
    console.log(`Created ${checkout.checkoutId} (${checkout.status}), expires ${checkout.expiresTime}`);
    console.log(`Checkout page: ${checkout.checkoutUrl}`);

    const found = await queryCheckout(checkout.checkoutId);
    console.log(`Looked up ${found.checkoutId}: status ${found.status}, ${found.transactionList?.length ?? 0} transaction(s)`);

    if (keepOpen) {
        console.log('Left open because of --keep.');
    } else {
        await closeCheckout(checkout.checkoutId);
        const closed = await queryCheckout(checkout.checkoutId);
        console.log(`Closed ${closed.checkoutId}: status ${closed.status}`);
    }

    console.log('PayCools connection works.');

} catch (err) {
    if (err instanceof PaycoolsError) {
        console.error(`PayCools error (HTTP ${err.status}, code ${err.code}): ${err.message}`);
    } else {
        console.error(err);
    }
    process.exitCode = 1;
}