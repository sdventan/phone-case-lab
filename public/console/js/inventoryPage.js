// inventoryPage.js: Stock for every machine slot (a phone model and a case type); admins can add or remove units with a reason (FR25, BR17)
import { setUpHeader, staffApi, showErrors, formatShortDate, formatTime } from './console.js';
import { keepLastWordsTogether } from '/js/text.js';

// Same limits as the server
const MAX_CHANGE = 1000;
const MAX_REASON_LENGTH = 200;

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

const errors = document.querySelector('#inventory-errors');
const statusLine = document.querySelector('#inventory-status');
const body = document.querySelector('#inventory-body');
const dialog = document.querySelector('#adjust-dialog');
const dialogErrors = document.querySelector('#adjust-errors');
const changeInput = document.querySelector('#adjust-change');
const reasonInput = document.querySelector('#adjust-reason');
const saveButton = document.querySelector('#adjust-save');

let isAdmin = false;

// The latest stock list from the server
let models = [];

// The slot being adjusted in the dialog
let editing = null;

const CASE_TYPES = { normal: 'Normal', magnetic: 'Magnetic' };

// For example "Galaxy S24, Magnetic"
function modelName(slot) {
    return `${slot.model_name}, ${CASE_TYPES[slot.case_type] ?? slot.case_type}`;
}

// Low stock: 1 or 2 cases left to sell
const LOW_STOCK = 2;

// The tiles; each also filters the table
const TILES = [
    { key: 'all', label: 'All Slots', tone: 'tone-ink', test: () => true },
    { key: 'sold-out', label: 'Sold Out', tone: 'tone-danger', test: (slot) => slot.units_available <= 0 },
    { key: 'low', label: 'Low Stock', tone: 'tone-warning', test: (slot) => slot.units_available > 0 && slot.units_available <= LOW_STOCK }
];

const tiles = document.querySelector('#inventory-tiles');
const chips = document.querySelector('#brand-chips');
const search = document.querySelector('#inventory-search');
const empty = document.querySelector('#inventory-empty');
const card = document.querySelector('.table-card');

// What is shown: a tile, a brand ('' for all), and the search words
let tileKey = 'all';
let brand = '';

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
    button.addEventListener('click', () => {
        tileKey = tile.key;
        showRows({ fade: true });
    });
    tiles.append(button);
}

function showTiles() {
    for (const button of tiles.children) {
        const tile = TILES.find((item) => item.key === button.dataset.key);
        const count = models.filter(tile.test).length;
        button.querySelector('.count-tile__number').textContent = String(count);
        button.classList.toggle('is-zero', count === 0);
        button.setAttribute('aria-pressed', String(tileKey === tile.key));
        button.setAttribute('aria-label', `${tile.label}: ${count} ${count === 1 ? 'slot' : 'slots'}`);
    }
}

// The brand chips come from the stock list, so a new brand shows up on its own
function showChips() {
    const brands = [...new Set(models.map((slot) => slot.brand))];
    const names = ['', ...brands];

    if (chips.children.length === names.length) {
        for (const chip of chips.children) {
            chip.setAttribute('aria-pressed', String(chip.dataset.brand === brand));
        }
        return;
    }

    chips.replaceChildren(...names.map((name) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'brand-chip';
        chip.dataset.brand = name;
        chip.textContent = name || 'All';
        chip.setAttribute('aria-pressed', String(name === brand));
        chip.addEventListener('click', () => {
            brand = name;
            showRows({ fade: true });
        });
        return chip;
    }));
}

// One table cell with a class (phones lay the cells out by class) holding text or elements
function cell(className, ...content) {
    const td = document.createElement('td');
    td.className = className;
    td.append(...content);
    return td;
}

// "5 of 7" with a short bar that fills up to the slot's capacity
function slotMeter(slot) {
    const meter = document.createElement('span');
    meter.className = 'slot-meter';
    meter.classList.toggle('is-empty', slot.units_on_hand === 0);

    const bar = document.createElement('span');
    bar.className = 'slot-meter__bar';
    bar.setAttribute('aria-hidden', 'true');

    const fill = document.createElement('span');
    fill.className = 'slot-meter__fill';
    fill.style.transform = `scaleX(${Math.min(1, slot.units_on_hand / slot.slot_capacity)})`;
    bar.append(fill);

    const text = document.createElement('span');
    text.className = 'slot-meter__text';
    text.textContent = meterText(slot);

    meter.append(bar, text);
    return meter;
}

// "5 of 7", plus "1 held" when cases are reserved for customers paying right now
function meterText(slot) {
    const count = `${slot.units_on_hand} of ${slot.slot_capacity}`;
    return slot.units_held > 0 ? `${count} · ${slot.units_held} held` : count;
}

// Available: a red Sold Out badge, an amber count when low, or the plain count
function availableBadge(slot) {
    const badge = document.createElement('span');

    if (slot.units_available <= 0) {
        badge.className = 'badge danger';
        badge.textContent = 'Sold Out';
    } else if (slot.units_available <= LOW_STOCK) {
        badge.className = 'badge warning';
        badge.textContent = `${slot.units_available} Left`;
    } else {
        badge.className = 'cell-strong';
        badge.textContent = `${slot.units_available} Left`;
    }
    badge.classList.add('slot__left');
    return badge;
}

// The small line under a slot: its machine code, price, whether customers can order it, and the last change
function slotDetails(slot) {
    const parts = [slot.machine_code, peso.format(slot.price)];

    if (!slot.is_supported) {
        parts.push('Not Offered');
    }
    if (slot.updated_at) {
        parts.push(`${formatShortDate(slot.updated_at)}, ${formatTime(slot.updated_at)}`);
    }

    // Each part stays on one line; a wrapped line breaks only after a dot, never inside the time
    const details = document.createElement('p');
    details.className = 'slot__details';

    parts.forEach((part, index) => {
        const piece = document.createElement('span');
        piece.textContent = index < parts.length - 1 ? `${part}\u00a0·` : part;
        details.append(piece, index < parts.length - 1 ? ' ' : '');
    });

    return details;
}

// One case slot: the meter, what is left, Adjust (admins only), and the details line.
// A slot that does not match the chosen tile steps back, so the phone's other slot stands out.
function slotCell(slot, type, matches) {
    const td = document.createElement('td');
    td.className = `slot-cell slot-cell--${type}`;

    // Phone cards have no column headings, so each slot names its case type there
    const label = document.createElement('p');
    label.className = 'slot__type';
    label.textContent = `${CASE_TYPES[type]} Case`;

    if (!slot) {
        const none = document.createElement('p');
        none.className = 'slot-none';
        none.textContent = `No ${CASE_TYPES[type]} Slot`;
        td.append(label, none);
        td.classList.add('is-missing');
        return td;
    }

    const main = document.createElement('div');
    main.className = 'slot__main';
    main.append(slotMeter(slot), availableBadge(slot));

    // Only admins get the button; the server still refuses employees (BR17)
    if (isAdmin) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'secondary slot__adjust';
        button.textContent = 'Adjust';
        button.setAttribute('aria-label', `Adjust stock for ${modelName(slot)}`);
        button.dataset.productId = slot.product_id;
        button.addEventListener('click', () => openDialog(slot));
        main.append(button);
    }

    td.append(label, main, slotDetails(slot));
    td.classList.toggle('is-muted', !matches);
    return td;
}

// One row per phone: its name, then its Normal and Magnetic slots side by side
function phoneRow(phone, tile) {
    const name = document.createElement('span');
    name.className = 'cell-strong';
    name.textContent = phone.model_name;

    const row = document.createElement('tr');
    row.append(
        cell('cell-phone', name),
        ...['normal', 'magnetic'].map((type) => {
            const slot = phone.slots[type];
            return slotCell(slot, type, slot ? tile.test(slot) : false);
        })
    );
    return row;
}

// A heading row for each brand: how many of its phones and slots are shown
function groupRow(name, phones) {
    const slotCount = phones.reduce((total, phone) => total + Object.keys(phone.slots).length, 0);

    const heading = document.createElement('th');
    heading.scope = 'colgroup';
    heading.colSpan = 3;
    heading.textContent = name;

    const total = document.createElement('span');
    total.textContent = `${phones.length} ${phones.length === 1 ? 'Phone' : 'Phones'} · ${slotCount} ${slotCount === 1 ? 'Slot' : 'Slots'}`;
    heading.append(total);

    const row = document.createElement('tr');
    row.className = 'group-row';
    row.append(heading);
    return row;
}

// The stock list has one entry per slot; this puts each phone's slots together, in the server's order
function groupByPhone(slots) {
    const phones = new Map();

    for (const slot of slots) {
        if (!phones.has(slot.model_id)) {
            phones.set(slot.model_id, { model_id: slot.model_id, brand: slot.brand, model_name: slot.model_name, slots: {} });
        }
        phones.get(slot.model_id).slots[slot.case_type] = slot;
    }

    return [...phones.values()];
}

// Draws the table from the stock already loaded, for the chosen tile, brand, and search.
// A phone shows when any of its slots matches the tile.
function showRows({ fade = false } = {}) {
    const tile = TILES.find((item) => item.key === tileKey);
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const shown = groupByPhone(models).filter((phone) => {
        const slots = Object.values(phone.slots);
        const text = `${phone.brand} ${phone.model_name} ${slots.map((slot) => slot.machine_code).join(' ')}`.toLowerCase().replaceAll('+', ' plus');
        return slots.some(tile.test) && (!brand || phone.brand === brand) && words.every((word) => text.includes(word));
    });

    const rows = [];

    for (const name of new Set(shown.map((phone) => phone.brand))) {
        const phones = shown.filter((phone) => phone.brand === name);
        rows.push(groupRow(name, phones), ...phones.map((phone) => phoneRow(phone, tile)));
    }

    body.replaceChildren(...rows);
    card.hidden = shown.length === 0;
    empty.hidden = shown.length > 0;

    if (fade) {
        const target = shown.length > 0 ? card : empty;
        target.classList.remove('is-fresh');
        void target.offsetWidth;
        target.classList.add('is-fresh');
    }

    showTiles();
    showChips();
}

async function loadInventory() {
    const { ok, data } = await staffApi('GET', '/staff/inventory');

    if (!ok) {
        // Keep the old rows, but say they may be out of date
        const stale = body.children.length > 0 ? ' The table below may be out of date.' : '';
        showErrors(errors, [(data.error ?? 'Could not load the inventory.') + stale]);
        return;
    }

    showErrors(errors, []);
    models = data;
    showRows();

    // A change just saved keeps its message; otherwise the line says when the stock was loaded
    if (!statusLine.dataset.keep) {
        statusLine.textContent = `Updated ${formatTime(new Date())}`;
    }
    delete statusLine.dataset.keep;
}

// ---------- Adjust stock (admins only) ----------

// The table is rebuilt after a save, so focus goes back to the same slot's new button
function focusAdjustButton(productId) {
    body.querySelector(`button[data-product-id="${productId}"]`)?.focus();
}

function showCounts(model) {
    const counts = document.querySelector('#adjust-counts');
    counts.textContent = `Now: ${model.units_on_hand} of ${model.slot_capacity} in the slot, ${model.units_held} held for paying customers, ${model.units_available} available.`;
    keepLastWordsTogether(counts);
}

function openDialog(model) {
    editing = model;
    document.querySelector('#adjust-title').textContent = `Adjust Stock: ${modelName(model)}`;
    showCounts(model);
    changeInput.value = '';
    reasonInput.value = '';
    showErrors(dialogErrors, []);
    dialog.showModal();
}

document.querySelector('#adjust-cancel').addEventListener('click', () => {
    dialog.close();
});

document.querySelector('#adjust-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    // An empty box becomes 0, which the same check rejects
    const change = Number(changeInput.value);
    const reason = reasonInput.value.trim();
    const problems = [];

    if (!Number.isInteger(change) || change === 0 || Math.abs(change) > MAX_CHANGE) {
        problems.push(`Enter a whole number from -${MAX_CHANGE} to ${MAX_CHANGE}, not 0. Use a minus sign to remove stock.`);
    }
    if (reason === '' || reason.length > MAX_REASON_LENGTH) {
        problems.push('Please give a reason, for example "New shipment".');
    }

    showErrors(dialogErrors, problems);

    if (problems.length > 0) {
        return;
    }

    saveButton.disabled = true;

    try {
        const result = await staffApi('POST', `/staff/inventory/${editing.product_id}/adjust`, { change, reason });

        if (result.ok) {
            dialog.close();
            statusLine.textContent = `${modelName(editing)}: ${editing.units_on_hand} → ${result.data.units_on_hand} in the slot.`;
            statusLine.dataset.keep = 'true';
            await loadInventory();
            focusAdjustButton(editing.product_id);
            return;
        }

        // For example 409: stock cannot go below the units held for paying customers
        showErrors(dialogErrors, result.data.errors ?? [result.data.error ?? 'Could not change the stock.']);

        // The dialog stays open with the fresh counts, so the admin can try a valid amount
        if (result.status === 409) {
            await loadInventory();
            const fresh = models.find((model) => model.product_id === editing.product_id);

            if (fresh) {
                editing = fresh;
                showCounts(fresh);
            }
        }

    } finally {
        saveButton.disabled = false;
    }
});

async function start() {
    const role = await setUpHeader();

    if (!role) {
        return;
    }

    isAdmin = role === 'admin';
    document.querySelector('#employee-note').hidden = isAdmin;
    document.querySelector('#refresh').addEventListener('click', loadInventory);
    search.addEventListener('input', () => showRows());

    // The connection came back: load the latest stock right away
    window.addEventListener('online', loadInventory);

    loadInventory();
}

start();
