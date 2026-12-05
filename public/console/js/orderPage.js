// orderPage.js: One order for staff: details, design, history, and the allowed next status (FR19, FR20, FR21, FR23, FR24)
import { setUpHeader, staffApi, showErrors, STATUS_LABELS, statusBadge, formatDateTime } from './console.js';
import { applyDrawing } from '/js/casePreview.js';
import { keepLastWordsTogether } from '/js/text.js';

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

// Plain button labels for each move in the State Model
const ACTION_LABELS = {
    'paid>printing': 'Start Printing',
    'print_failed>printing': 'Reprint',
    'printing>print_failed': 'Print Failed',
    'printing>ready_for_pickup': 'Print Complete: Ready For Pickup',
    'printing>awaiting_courier': 'Print Complete: Ready For Courier',
    'ready_for_pickup>order_completed': 'Customer Picked Up',
    'awaiting_courier>out_for_delivery': 'Handed To Courier',
    'out_for_delivery>order_completed': 'Delivered',
    'out_for_delivery>delivery_failed': 'Delivery Failed'
};

const CASE_TYPES = { normal: 'Normal', magnetic: 'Magnetic' };

const CHANGED_BY = { system: 'System', employee: 'Employee', admin: 'Admin' };

const orderKey = new URLSearchParams(window.location.search).get('key');
const errors = document.querySelector('#order-errors');
const details = document.querySelector('#order-details');
const dialog = document.querySelector('#status-dialog');
const statusErrors = document.querySelector('#status-errors');
const noteInput = document.querySelector('#status-note');
const confirmButton = document.querySelector('#status-confirm');
const title = document.querySelector('#order-title');
const message = document.querySelector('#order-message');

// Reload the order when staff come back to a tab left open longer than this
const STALE_MS = 60 * 1000;

// The order on screen, when it was loaded, and the move waiting for confirmation
let current = null;
let loadedAt = 0;
let pending = null;

// Back to the queue with the same filter, if that is where staff came from
if (document.referrer) {
    const from = new URL(document.referrer);

    if (from.origin === window.location.origin && from.pathname === '/console/') {
        document.querySelector('#back-link').href = from.pathname + from.search;
    }
}

function actionLabel(from, to) {
    return ACTION_LABELS[`${from}>${to}`] ?? STATUS_LABELS[to] ?? to;
}

// One label and value pair in the facts card
function addFact(list, label, value) {
    const pair = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    pair.append(term, detail);
    list.append(pair);
}

// The design on the phone's own case drawing; the plain case when there is no design
function showCase(order) {
    const caseElement = document.querySelector('#staff-case');
    const art = document.querySelector('#staff-case-art');

    applyDrawing(caseElement, order.drawing_key, order.case_type === 'magnetic');
    art.replaceChildren();

    if (order.design) {
        const image = document.createElement('img');
        image.src = order.design.download_url;
        image.alt = '';
        art.append(image);
    }
}

// Status history: one entry per change, oldest first, with who made it and any note
function showHistory(history) {
    const list = document.querySelector('#history-list');
    list.replaceChildren();

    for (const change of history) {
        const item = document.createElement('li');

        const heading = document.createElement('p');
        heading.className = 'timeline__title';
        heading.textContent = STATUS_LABELS[change.to_status] ?? change.to_status;

        const meta = document.createElement('p');
        meta.className = 'timeline__meta';
        meta.textContent = [
            formatDateTime(change.changed_at),
            CHANGED_BY[change.changed_by_type] ?? change.changed_by_type,
            change.from_status ? `From ${STATUS_LABELS[change.from_status]}` : null
        ].filter(Boolean).join(' · ');

        item.append(heading, meta);

        if (change.note) {
            const note = document.createElement('p');
            note.className = 'timeline__note';
            note.textContent = change.note;
            item.append(note);
        }

        list.append(item);
    }
}

function render(order) {
    const name = order.order_id ?? `Order ${order.order_key}`;
    document.title = `${name} - Phone Case Lab Staff`;
    title.textContent = name;
    statusBadge(order.status, document.querySelector('#order-status'));
    // Each part stays whole; on a narrow screen the line breaks only after the dot
    const subParts = [
        order.paid_at ? `Paid ${formatDateTime(order.paid_at)}` : null,
        order.fulfillment_type === 'delivery' ? 'Delivery' : 'Pick Up At The Machine'
    ].filter(Boolean);
    document.querySelector('#order-sub').replaceChildren(...subParts.flatMap((part, index) => {
        const piece = document.createElement('span');
        piece.className = 'nowrap';
        piece.textContent = index < subParts.length - 1 ? `${part}\u00a0·` : part;
        return index < subParts.length - 1 ? [piece, ' '] : [piece];
    }));

    // Customer and order; the later times show only once they happen
    const facts = document.querySelector('#order-facts');
    facts.replaceChildren();
    addFact(facts, 'Customer', order.customer_name);
    addFact(facts, 'Email', order.customer_email);
    addFact(facts, 'Mobile', order.customer_phone);
    addFact(facts, 'Get It', order.fulfillment_type === 'delivery' ? `Delivery To ${order.delivery_address}` : 'Pick Up At The Machine');
    addFact(facts, 'Case', `${order.model_name}, ${CASE_TYPES[order.case_type] ?? order.case_type}`);
    addFact(facts, 'Machine Code', order.machine_code);
    addFact(facts, 'Price', peso.format(order.price_at_order));
    addFact(facts, 'Confirmation Number', order.confirmation_number ?? '—');
    addFact(facts, 'Paid', formatDateTime(order.paid_at));

    if (order.print_completed_at) {
        addFact(facts, 'Print Complete', formatDateTime(order.print_completed_at));
    }
    if (order.completed_at) {
        addFact(facts, 'Completed', formatDateTime(order.completed_at));
    }

    // Design: the preview and download use the same 5-minute link
    const hasDesign = order.design !== null;
    document.querySelector('#design-area').hidden = !hasDesign;
    document.querySelector('#no-design').hidden = hasDesign;
    showCase(order);

    if (hasDesign) {
        document.querySelector('#design-download').href = order.design.download_url;
        document.querySelector('#design-info').textContent = `${order.design.width_px} × ${order.design.height_px} pixels · ${order.design.content_type === 'image/png' ? 'PNG' : 'JPEG'}`;
    }

    // Next step buttons: only the allowed moves; failures are red
    const actions = document.querySelector('#actions');
    actions.replaceChildren();

    for (const step of order.allowed_next) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = actionLabel(order.status, step.status);

        if (step.note_required) {
            button.className = 'danger';
        }

        button.addEventListener('click', () => openDialog(step));
        actions.append(button);
    }

    document.querySelector('#no-actions').hidden = order.allowed_next.length > 0;

    showHistory(order.history);
}

async function loadOrder() {
    if (!/^[1-9]\d{0,17}$/.test(orderKey ?? '')) {
        showErrors(errors, ['This page needs an order number in its address, for example ?key=41.']);
        return;
    }

    const { ok, status, data } = await staffApi('GET', `/staff/orders/${orderKey}`);

    if (!ok) {
        // A dropped connection keeps the order on screen, marked as possibly out of date
        if (status === 0 && current) {
            showErrors(errors, [`${data.error} The order below may be out of date.`]);
            return;
        }

        details.hidden = true;
        showErrors(errors, [status === 404 ? 'Order not found.' : (data.error ?? 'Could not load the order.')]);
        return;
    }

    showErrors(errors, []);
    current = data;
    loadedAt = Date.now();
    render(data);
    details.hidden = false;
}

// The design link works for a few minutes; an old one gets replaced before downloading
document.querySelector('#design-download').addEventListener('click', async (event) => {
    const ageSeconds = (Date.now() - loadedAt) / 1000;

    if (!current?.design || ageSeconds < current.design.download_expires_in_seconds - 30) {
        return;
    }

    event.preventDefault();
    await loadOrder();

    if (current?.design && Date.now() - loadedAt < 5000) {
        window.location.href = current.design.download_url;
    }
});

// Back to a tab left open, or the connection came back: show the latest order
// Not while the dialog is open, so a note being typed is not lost
function refreshIfStale() {
    if (!document.hidden && !dialog.open && current && Date.now() - loadedAt > STALE_MS) {
        loadOrder();
    }
}

// ---------- Confirming a status change ----------

function openDialog(step) {
    pending = step;
    document.querySelector('#status-dialog-title').textContent = `${actionLabel(current.status, step.status)}?`;

    // At pickup, staff check the customer's confirmation number before handing over the case
    const dialogText = document.querySelector('#status-dialog-text');
    dialogText.textContent =
        current.status === 'ready_for_pickup' && step.status === 'order_completed'
            ? `Before handing over the case, check that the customer's confirmation number is ${current.confirmation_number}.`
            : `This changes the order from ${STATUS_LABELS[current.status]} to ${STATUS_LABELS[step.status]}.`;
    keepLastWordsTogether(dialogText);

    document.querySelector('#note-hint').textContent = step.note_required ? '(Required: What Happened?)' : '(Optional)';
    noteInput.value = '';
    message.textContent = '';
    showErrors(statusErrors, []);
    dialog.showModal();
}

document.querySelector('#status-cancel').addEventListener('click', () => {
    dialog.close();
});

document.querySelector('#status-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const note = noteInput.value.trim();

    if (pending.note_required && note === '') {
        showErrors(statusErrors, ['Please write what happened.']);
        return;
    }

    confirmButton.disabled = true;

    try {
        const result = await staffApi('POST', `/staff/orders/${orderKey}/status`, {
            to_status: pending.status,
            ...(note === '' ? {} : { note })
        });

        // Say what changed and put focus on the heading, since the clicked button is gone
        if (result.ok) {
            const newStatus = pending.status;
            dialog.close();
            await loadOrder();
            message.textContent = `Changed to ${STATUS_LABELS[newStatus]}.`;
            title.focus();
            return;
        }

        // Someone else changed this order a moment ago: show the fresh order and explain
        if (result.status === 409) {
            dialog.close();
            await loadOrder();
            showErrors(errors, [`${result.data.error} The order has been refreshed.`]);
            title.focus();
            return;
        }

        showErrors(statusErrors, result.data.errors ?? [result.data.error ?? 'Could not change the status.']);

    } finally {
        confirmButton.disabled = false;
    }
});

async function start() {
    const role = await setUpHeader();

    if (role) {
        document.addEventListener('visibilitychange', refreshIfStale);
        window.addEventListener('online', () => {
            if (!dialog.open) {
                loadOrder();
            }
        });
        loadOrder();
    }
}

start();
