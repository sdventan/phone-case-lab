// payment.js: The page PayCools sends the customer back to (/payment). It waits for the payment callback, then shows
// the confirmation number, the order, where it is now, and where to get it (FR16, FR18, E12).
// The customer's own case is shown on the right: their phone's drawing with the design they approved.
import { apiRequest } from './api.js';
import { loadOrder, clearOrder } from './storage.js';
import { BASE_DRAWING, applyDrawing, restoreDesign, clearDesign } from './casePreview.js';
import { keepLastWordsTogether } from './text.js';

const CHECK_EVERY_MS = 3000;
const MAX_CHECKS = 20;
const MAX_ATTEMPTS = 3;

// The celebration plays once per order in this tab, not on every reload
const CELEBRATED_KEY = 'vclubCelebrated';

const CASE_TYPE_LABELS = { normal: 'Normal', magnetic: 'Magnetic' };
const GET_LABELS = { pickup: 'Pick Up At The Machine', delivery: 'Delivered To You' };

// How far along the order is, as the last step reached on the three-step rail (1 Paid, 2 Printing, 3 Ready or Out)
const PROGRESS = {
    paid: 1,
    printing: 2,
    print_failed: 2,
    ready_for_pickup: 3,
    pickup_unclaimed: 3,
    awaiting_courier: 3,
    out_for_delivery: 3,
    delivery_failed: 3,
    order_completed: 4
};

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

const states = ['checking', 'paid', 'waiting', 'expired', 'unknown'];
const layout = document.querySelector('#confirm-layout');
const casePanel = document.querySelector('#confirm-case');
const casePreview = casePanel.querySelector('.js-case-preview');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let checksLeft = MAX_CHECKS;
let timer = null;
let hasDesign = false;

function showState(name) {
    for (const state of states) {
        document.querySelector(`#state-${state}`).hidden = state !== name;
    }
    casePanel.dataset.state = name;
    document.querySelector(`#state-${name} h1`).focus({ preventScroll: true });
}

// Shows the support contact on every state (FR18)
async function showSupport() {
    const { ok, data } = await apiRequest('GET', '/support');
    const support = document.querySelector('#support');

    if (ok && data.email) {
        support.textContent = data.phone
            ? `Questions? Contact us at ${data.email} or ${data.phone}.`
            : `Questions? Contact us at ${data.email}.`;
        keepLastWordsTogether(support);
    }
}

// The case panel: the phone's drawing (with the Magnetic ring when it is a Magnetic case) and the name under it
function showCase(order) {
    if (casePanel.dataset.state === 'loading') {
        casePanel.dataset.state = 'checking';
    }

    applyDrawing(casePreview, order.drawing_key, order.case_type === 'magnetic');

    document.querySelector('#case-model').textContent = `Your ${order.model_name} Case`;
    document.querySelector('#case-detail').textContent = order.status === 'order_expired'
        ? 'This Case Was Released'
        : hasDesign
            ? 'Your Design, Exactly As You Approved It'
            : `${peso.format(order.price_at_order)} · ${CASE_TYPE_LABELS[order.case_type]} Case`;
}

// The three-step rail: steps before the current one are filled, the current one is darker and bold
function showProgress(status) {
    const reached = PROGRESS[status] ?? 1;
    const steps = document.querySelectorAll('#confirm-progress li');

    steps.forEach((step, index) => {
        const number = index + 1;
        step.classList.toggle('is-done', number < reached || reached > steps.length);
        if (number === Math.min(reached, steps.length)) {
            step.setAttribute('aria-current', 'step');
        } else {
            step.removeAttribute('aria-current');
        }
    });
}

function showPaid(order) {
    clearTimeout(timer);

    const delivery = order.fulfillment_type === 'delivery';

    document.querySelector('#confirmation-number').textContent = order.confirmation_number;
    document.querySelector('#order-id').textContent = order.order_id;
    document.querySelector('#number-hint').textContent = delivery ? 'Keep It For Your Delivery' : 'Show This At The Machine';

    document.querySelector('#fact-case').textContent = `${order.model_name}, ${CASE_TYPE_LABELS[order.case_type]} Case`;
    document.querySelector('#fact-paid').textContent = peso.format(order.price_at_order);
    document.querySelector('#fact-get').textContent = GET_LABELS[order.fulfillment_type] ?? GET_LABELS.pickup;
    document.querySelector('#fact-address-row').hidden = !(delivery && order.delivery_address);
    document.querySelector('#fact-address').textContent = order.delivery_address ?? '';

    document.querySelector('#progress-last').textContent = delivery ? 'Out For Delivery' : 'Ready For Pickup';
    showProgress(order.status);

    // PLACEHOLDER: confirm the timing for online orders with the owner
    document.querySelector('#visit-place').textContent = delivery ? 'We Send It To Your Address' : 'Ayala Malls Fairview Terraces, UG Floor';
    document.querySelector('#visit-when').textContent = delivery
        ? 'Ready within 3 days, then it goes out with the courier.'
        : 'Ready within 3 days. Pick it up within 7 days after that.';
    document.querySelector('#directions').hidden = delivery;

    showCase(order);
    showState('paid');
    celebrateOnce(order.order_key);
}

// Swings the case in and pops the badge, the first time this tab sees the order paid
function celebrateOnce(orderKey) {
    let seen = null;

    try {
        seen = sessionStorage.getItem(CELEBRATED_KEY);
        sessionStorage.setItem(CELEBRATED_KEY, String(orderKey));
    } catch {
        seen = null;
    }

    if (seen === String(orderKey)) {
        return;
    }

    layout.classList.add('is-celebrating');

    // Done after the last sparkle (about 2.1 seconds, or half a second with Reduce Motion)
    setTimeout(() => layout.classList.remove('is-celebrating'), reduceMotion.matches ? 700 : 2200);
}

// Asks the server for the order; only the payment callback (or the sweep) marks it Paid, never this page
async function check(saved) {
    const { ok, status, data } = await apiRequest('GET', `/orders/${saved.orderKey}`, { token: saved.token });

    // The token no longer matches an order (for example, the database was reset)
    if (status === 401 || status === 404) {
        showUnknown();
        return;
    }

    if (ok) {
        showCase(data);
    }

    if (ok && data.status === 'order_expired') {
        showState('expired');
        return;
    }

    // Paid, or already further along (for example Printing)
    if (ok && data.status !== 'awaiting_payment') {
        showPaid(data);
        return;
    }

    checksLeft -= 1;

    if (checksLeft > 0) {
        timer = setTimeout(() => check(saved), CHECK_EVERY_MS);
        return;
    }

    // Still not paid after about a minute: offer a retry only if attempts are left and the hold is still on
    const canRetry = ok && data.attempts_used < MAX_ATTEMPTS && new Date(data.hold_expires_at) > new Date();
    document.querySelector('#try-again').hidden = !canRetry;
    // With no retry, Keep Waiting is the only way forward, so it becomes the main button
    document.querySelector('#keep-waiting').classList.toggle('secondary', canRetry);
    showState('waiting');
}

// Nothing about the order can be shown: the base phone, no design
function showUnknown() {
    clearTimeout(timer);
    applyDrawing(casePreview, BASE_DRAWING);
    casePreview.querySelector('.preview-design').replaceChildren();
    document.querySelector('#case-model').textContent = 'Your Case';
    document.querySelector('#case-detail').textContent = '';
    showState('unknown');
}

document.querySelector('#keep-waiting').addEventListener('click', () => {
    checksLeft = MAX_CHECKS;
    showState('checking');
    check(loadOrder());
});

// Copy: the button says "Copied" for a moment, and screen readers hear it once
let copiedTimer = null;

document.querySelector('#copy-button').addEventListener('click', async () => {
    const number = document.querySelector('#confirmation-number').textContent;
    const label = document.querySelector('#copy-label');
    const status = document.querySelector('#copy-status');

    try {
        await navigator.clipboard.writeText(number);
        label.textContent = 'Copied';
        status.textContent = 'Confirmation number copied.';
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => {
            label.textContent = 'Copy';
            status.textContent = '';
        }, 2000);
    } catch {
        status.textContent = 'Could not copy automatically. Please select the number and copy it.';
    }
});

// A new order starts empty: the finished order and its design are cleared from this tab first
// (otherwise the order page would see the paid order and send the customer back here)
for (const link of document.querySelectorAll('.js-new-order')) {
    link.addEventListener('click', () => {
        clearDesign();
        clearOrder();
    });
}

// The panel stays in view under the header, so it needs the header's height
function measureHeader() {
    const header = document.querySelector('.site-header');
    document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`);
}

function start() {
    measureHeader();
    window.addEventListener('resize', measureHeader);
    // Headings and paragraphs keep their last 4 words together, so no line ends with one word alone
    document.querySelectorAll('.confirm-state h1').forEach((element) => keepLastWordsTogether(element));
    document.querySelectorAll('.confirm-lead').forEach((element) => keepLastWordsTogether(element));
    showSupport();

    const saved = loadOrder();
    const orderInUrl = new URLSearchParams(window.location.search).get('order');

    // The order and its token live in this tab; without them the order cannot be looked up
    if (!saved || (orderInUrl && orderInUrl !== String(saved.orderKey))) {
        showUnknown();
        return;
    }

    // The design they approved on the order page, kept in this tab
    restoreDesign();
    hasDesign = casePreview.querySelector('.preview-design img') !== null;

    showState('checking');
    // The phone is not known until the server answers, so the case waits out of sight instead of changing shape
    casePanel.dataset.state = 'loading';
    check(saved);
}

start();
