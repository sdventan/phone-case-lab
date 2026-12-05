// index.js: The order queue: paid orders that need work, oldest paid first (FR19, FR24).
// Count tiles show what each order needs next and filter the list; finished orders are one menu away.
import { setUpHeader, staffApi, showErrors, STATUS_LABELS, statusBadge, formatDateTime, formatTime, formatAge } from './console.js';

// Check for new orders every 30 seconds
const REFRESH_MS = 30 * 1000;

// An order still waiting to print after this long is marked late
const LATE_MS = 2 * 60 * 60 * 1000;

// The tiles, in the order the work happens; '' is every order that still needs work
const TILES = [
    { key: '', label: 'Needs Work', tone: 'tone-ink', statuses: null },
    { key: 'paid', label: 'To Print', tone: '', statuses: ['paid'] },
    { key: 'printing', label: 'Printing', tone: '', statuses: ['printing'] },
    { key: 'print_failed', label: 'Print Failed', tone: 'tone-danger', statuses: ['print_failed'] },
    { key: 'ready_for_pickup', label: 'Ready For Pickup', tone: 'tone-success', statuses: ['ready_for_pickup'] },
    { key: 'delivery', label: 'Delivery', tone: 'tone-lilac', statuses: ['awaiting_courier', 'out_for_delivery'] }
];

// Orders that no longer need work; the server returns these only when asked by status
const FINISHED = ['order_completed', 'pickup_unclaimed', 'delivery_failed', 'order_expired'];

// For these, the wait is counted from payment; for the rest, from when printing finished
const WAITING_FROM_PAID = ['paid', 'printing', 'print_failed'];

const filter = document.querySelector('#status-filter');
const tiles = document.querySelector('#queue-tiles');
const body = document.querySelector('#queue-body');
const card = document.querySelector('#queue-card');
const empty = document.querySelector('#queue-empty');
const errors = document.querySelector('#queue-errors');
const updated = document.querySelector('#updated');

// What is shown: a tile key, or a finished status
let view = '';

// The latest answers from the server
let needsWork = [];
let finished = [];

// Counts requests, so an older answer that arrives late is ignored
let latestRequest = 0;

for (const status of FINISHED) {
    filter.append(new Option(STATUS_LABELS[status], status));
}

// Start with the view from the address; older links named one status, which maps to its tile
const startStatus = new URLSearchParams(window.location.search).get('status') ?? '';

if (['awaiting_courier', 'out_for_delivery'].includes(startStatus)) {
    view = 'delivery';
} else if (TILES.some((tile) => tile.key === startStatus) || FINISHED.includes(startStatus)) {
    view = startStatus;
}

function isFinishedView() {
    return FINISHED.includes(view);
}

// ---------- Tiles ----------

for (const tile of TILES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `count-tile ${tile.tone}`.trim();
    button.dataset.key = tile.key;

    const number = document.createElement('span');
    number.className = 'count-tile__number';
    number.textContent = '–';

    const label = document.createElement('span');
    label.className = 'count-tile__label';
    label.textContent = tile.label;

    button.append(number, label);
    button.addEventListener('click', () => changeView(tile.key));
    tiles.append(button);
}

function ordersFor(tile) {
    return tile.statuses ? needsWork.filter((order) => tile.statuses.includes(order.status)) : needsWork;
}

function showTiles() {
    for (const button of tiles.children) {
        const tile = TILES.find((item) => item.key === button.dataset.key);
        const count = ordersFor(tile).length;
        button.querySelector('.count-tile__number').textContent = String(count);
        button.classList.toggle('is-zero', count === 0);
        button.setAttribute('aria-pressed', String(!isFinishedView() && view === tile.key));
        button.setAttribute('aria-label', `${tile.label}: ${count} ${count === 1 ? 'order' : 'orders'}`);
    }
}

// ---------- Rows ----------

// One table cell with a class (phones lay the cells out by class) holding text or elements
function cell(className, ...content) {
    const td = document.createElement('td');
    td.className = className;
    td.append(...content);
    return td;
}

function subLine(text) {
    const span = document.createElement('span');
    span.className = 'cell-sub';
    span.textContent = text;
    return span;
}

// "3h 10m" since payment (or since printing finished), marked late when printing is overdue
function waitingCell(order) {
    const from = WAITING_FROM_PAID.includes(order.status) ? order.paid_at : (order.print_completed_at ?? order.paid_at);
    const td = cell('cell-time');

    if (!from) {
        td.textContent = '—';
        return td;
    }

    const age = Date.now() - new Date(from).getTime();
    td.textContent = formatAge(from);
    td.title = `Paid ${formatDateTime(order.paid_at)}`;

    if (['paid', 'print_failed'].includes(order.status) && age > LATE_MS) {
        td.classList.add('is-late');
        td.append(subLine('Over 2 hours'));
    }

    return td;
}

function row(order) {
    const link = document.createElement('a');
    link.className = 'row-link';
    link.href = `/console/order.html?key=${encodeURIComponent(order.order_key)}`;
    link.textContent = order.order_id ?? `Order ${order.order_key}`;

    const caseName = document.createElement('span');
    caseName.className = 'cell-strong';
    caseName.textContent = `${order.model_name} · ${order.case_type === 'magnetic' ? 'Magnetic' : 'Normal'}`;

    const tr = document.createElement('tr');
    tr.append(
        cell('cell-order', link),
        cell('cell-case', caseName, subLine(order.machine_code)),
        cell('cell-customer', order.customer_name),
        cell('cell-get', order.fulfillment_type === 'delivery' ? 'Delivery' : 'Pickup'),
        cell('cell-status', statusBadge(order.status)),
        isFinishedView() ? cell('cell-time', formatDateTime(order.paid_at)) : waitingCell(order)
    );
    return tr;
}

function viewLabel() {
    return isFinishedView() ? STATUS_LABELS[view] : TILES.find((tile) => tile.key === view).label;
}

// Shows the current view from the data already loaded; fades the list in when the view just changed
function showRows({ fade = false } = {}) {
    const orders = isFinishedView() ? finished : ordersFor(TILES.find((tile) => tile.key === view));

    document.querySelector('#time-heading').textContent = isFinishedView() ? 'Paid' : 'Waiting';
    document.querySelector('#queue-caption').textContent = `Orders: ${viewLabel()}`;
    body.replaceChildren(...orders.map(row));

    card.hidden = orders.length === 0;
    empty.hidden = orders.length > 0;
    document.querySelector('#queue-empty-title').textContent = isFinishedView() ? 'No Orders Here Yet' : 'All Caught Up';
    document.querySelector('#queue-empty-text').textContent = isFinishedView()
        ? `Orders that reach ${STATUS_LABELS[view]} show up here.`
        : 'New paid orders show up here on their own.';

    if (fade) {
        const shown = orders.length > 0 ? card : empty;
        shown.classList.remove('is-fresh');
        void shown.offsetWidth;
        shown.classList.add('is-fresh');
    }

    showTiles();
}

// ---------- Loading ----------

async function loadQueue() {
    const requestNumber = ++latestRequest;
    const finishedStatus = isFinishedView() ? view : null;

    const [work, done] = await Promise.all([
        staffApi('GET', '/staff/orders'),
        finishedStatus ? staffApi('GET', `/staff/orders?status=${encodeURIComponent(finishedStatus)}`) : null
    ]);

    // A newer request started while this one was loading, so its answer wins
    if (requestNumber !== latestRequest) {
        return;
    }

    const failed = [work, done].find((answer) => answer && !answer.ok);

    if (failed) {
        // Keep the old rows, but say they may be out of date
        const stale = body.children.length > 0 ? ' The list below may be out of date.' : '';
        showErrors(errors, [(failed.data.error ?? 'Could not load the orders.') + stale]);
        return;
    }

    showErrors(errors, []);
    needsWork = work.data;
    finished = done ? done.data : [];
    showRows();
    updated.textContent = `Updated ${formatTime(new Date())}`;
}

// Keep the view in the address, so Back and reloading show the same list
function changeView(key) {
    view = key;
    filter.value = isFinishedView() ? key : '';

    const url = new URL(window.location.href);

    if (key) {
        url.searchParams.set('status', key);
    } else {
        url.searchParams.delete('status');
    }

    history.replaceState(null, '', url);

    // Needs-work views are already loaded; a finished status needs its own list first
    if (isFinishedView()) {
        finished = [];
        loadQueue().then(() => showRows({ fade: true }));
    } else {
        showRows({ fade: true });
    }
}

async function start() {
    const role = await setUpHeader();

    // Not signed in yet (sign-in started) or not staff: nothing more to show
    if (!role) {
        return;
    }

    filter.value = isFinishedView() ? view : '';
    filter.addEventListener('change', () => changeView(filter.value));
    document.querySelector('#refresh').addEventListener('click', loadQueue);

    // Refresh on a timer, but not while the tab is hidden
    setInterval(() => {
        if (!document.hidden) {
            loadQueue();
        }
    }, REFRESH_MS);

    // The connection came back: load the latest list right away
    window.addEventListener('online', loadQueue);

    showTiles();
    loadQueue();
}

start();
