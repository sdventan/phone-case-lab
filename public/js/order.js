// order.js: Runs the order steps on order.html: Form 1 (details), Form 2 (phone model), Form 3 (design), Form 4 (payment method),
// the hold countdown, the stepper, and the "Your Case" panel with its live case preview
import { apiRequest } from './api.js';
import { saveOrder, loadOrder, clearOrder } from './storage.js';
import { BASE_DRAWING, applyDrawing, designRatioFor, setModel, visibleDesignAreas, showDesign, keepDesign, restoreDesign, clearDesign, startPrinting } from './casePreview.js';
import { keepLastWordsTogether, preventLonelyWords } from './text.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// The hold lasts 15 minutes; the bar shows how much is left
const HOLD_SECONDS = 15 * 60;
const WARNING_SECONDS = 5 * 60;

// Same rules as the server; the server still checks everything (NFR3)
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9 -]{7,19}$/;

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

const steps = {
    info: document.querySelector('#step-info'),
    model: document.querySelector('#step-model'),
    design: document.querySelector('#step-design'),
    pay: document.querySelector('#step-pay'),
    offline: document.querySelector('#step-offline'),
    expired: document.querySelector('#step-expired'),
    tries: document.querySelector('#step-tries')
};

const infoForm = document.querySelector('#info-form');
const infoErrors = document.querySelector('#info-errors');
const deliveryFields = document.querySelector('#delivery-fields');
const modelForm = document.querySelector('#model-form');
const modelList = document.querySelector('#model-list');
const modelErrors = document.querySelector('#model-errors');
const phoneSearch = document.querySelector('#phone-search');
const brandView = document.querySelector('#brand-view');
const brandList = document.querySelector('#brand-list');
const phoneView = document.querySelector('#phone-view');
const phoneViewTitle = document.querySelector('#phone-view-title');
const phoneViewLegend = document.querySelector('#phone-view-legend');
const allBrandsButton = document.querySelector('#all-brands');
const noMatches = document.querySelector('#no-matches');
const noMatchesText = document.querySelector('#no-matches-text');
const pickerHead = document.querySelector('.picker-head');
const phoneFieldset = phoneView.querySelector('fieldset');
const holdButton = document.querySelector('#hold-button');
const holdBanner = document.querySelector('#hold-banner');
const holdTime = document.querySelector('#hold-time');
const holdBar = document.querySelector('#hold-bar');
const holdFill = document.querySelector('#hold-fill');
const holdAnnouncer = document.querySelector('#hold-announcer');

const yourCaseModel = document.querySelector('#your-case-model');
const yourCasePrice = document.querySelector('#your-case-price');
const yourCaseType = document.querySelector('#your-case-type');
const caseTypeField = document.querySelector('#case-type');
const caseTypeList = document.querySelector('#case-type-list');
const yourCaseGet = document.querySelector('#your-case-get');

// Minutes left at which screen readers hear the time
const ANNOUNCE_AT_SECONDS = [300, 60];
let announced = new Set();

// Form 1's answers, kept in memory until the order is created in Form 2
let customer = null;
let countdownTimer = null;

// The phone list from the server, and the model the customer chose
let models = [];
let chosenModel = null;

// The case the customer chose for that phone: { product_id, case_type, price, units_available }
let chosenCase = null;

const CASE_TYPE_LABELS = { normal: 'Normal', magnetic: 'Magnetic' };


const GET_LABELS = { pickup: 'Pick Up At The Machine', delivery: 'Delivered To You' };

// ---------- Helpers ----------

// The four steps in order; the offline and hold-ended screens are not part of the stepper
const STEP_ORDER = ['info', 'model', 'design', 'pay'];
const stepperItems = [...document.querySelectorAll('#order-stepper li')];
let currentStep = null;

// Shows one step and hides the rest, updates the stepper, slides the step in, then moves focus to its heading
function showStep(name) {
    const from = STEP_ORDER.indexOf(currentStep);
    const to = STEP_ORDER.indexOf(name);
    const changed = currentStep !== name;
    currentStep = name;

    for (const [key, section] of Object.entries(steps)) {
        section.hidden = key !== name;
    }

    if (to >= 0) {
        stepperItems.forEach((item, i) => {
            item.classList.toggle('is-done', i < to);
            if (i === to) {
                item.setAttribute('aria-current', 'step');
            } else {
                item.removeAttribute('aria-current');
            }
        });
    }

    // Forward slides in from the right, back from the left; Reduce Motion only fades
    if (changed && from >= 0) {
        const offset = to >= 0 && to < from ? -24 : 24;
        const frames = reduceMotion.matches
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [{ opacity: 0, transform: `translateX(${offset}px)` }, { opacity: 1, transform: 'none' }];
        steps[name].animate(frames, { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }

    steps[name].querySelector('h2').focus();
}

// ---------- Your Case panel ----------

// The case to choose for a phone: the type asked for if it is in stock, otherwise Normal, otherwise any case in stock
function pickCase(model, preferredType) {
    const inStock = model.cases.filter((item) => item.units_available > 0);
    return inStock.find((item) => item.case_type === preferredType)
        ?? inStock.find((item) => item.case_type === 'normal')
        ?? inStock[0]
        ?? null;
}

// Shows the chosen phone and case in the Your Case panel, and turns the case to the right drawing
function showChosenCase() {
    yourCaseModel.textContent = chosenModel ? chosenModel.model_name : 'Choose Your Phone';
    yourCasePrice.textContent = chosenCase ? peso.format(chosenCase.price) : '';
    yourCaseType.textContent = chosenCase ? CASE_TYPE_LABELS[chosenCase.case_type] : '';
    // No phone yet: the base phone, under the Choose Your Phone caption
    setModel(chosenModel ? chosenModel.drawing_key : BASE_DRAWING, chosenCase?.case_type === 'magnetic');
}

// Chooses a phone (or none), keeping the customer's case type when the new phone has it
function showChosenModel(model) {
    chosenModel = model;
    chosenCase = model ? pickCase(model, chosenCase?.case_type) : null;
    showChosenCase();
    renderCaseTypes();
}

function showGetChoice(type) {
    yourCaseGet.textContent = GET_LABELS[type] ?? GET_LABELS.pickup;
}

// Loads the phone list once (it is also needed after a reload, to name the chosen model)
async function fetchModels() {
    const { ok, data } = await apiRequest('GET', '/phone-models');

    if (ok) {
        models = data;
    }
    return { ok, data };
}

// Lists error messages; textContent keeps any text from the server from running as HTML
function showErrors(list, messages) {
    list.replaceChildren();

    for (const message of messages) {
        const item = document.createElement('li');
        item.textContent = message;
        list.append(item);
    }

    list.hidden = messages.length === 0;
}

// ---------- Hold countdown (display only; the server's sweep really ends the hold) ----------

function startCountdown(holdExpiresAt) {
    const end = new Date(holdExpiresAt).getTime();

    clearInterval(countdownTimer);
    announced = new Set();
    holdBanner.hidden = false;

    function tick() {
        const secondsLeft = Math.max(0, Math.round((end - Date.now()) / 1000));
        holdTime.textContent = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
        holdFill.style.transform = `scaleX(${Math.min(1, secondsLeft / HOLD_SECONDS)})`;
        holdBar.classList.toggle('is-warning', secondsLeft <= WARNING_SECONDS);

        // Announce once when 5 minutes and 1 minute are left (also right away if the page is reloaded later than that)
        for (const mark of ANNOUNCE_AT_SECONDS) {
            if (secondsLeft > 0 && secondsLeft <= mark && !announced.has(mark)) {
                ANNOUNCE_AT_SECONDS.filter((m) => m >= mark).forEach((m) => announced.add(m));
                const minutes = Math.ceil(secondsLeft / 60);
                holdAnnouncer.textContent = `${minutes} minute${minutes === 1 ? '' : 's'} left on your hold.`;
            }
        }

        if (secondsLeft === 0) {
            clearInterval(countdownTimer);
            holdEnded();
        }
    }

    tick();
    countdownTimer = setInterval(tick, 1000);
}

function holdEnded() {
    // Close the "is this final?" dialog and remove the picture if the hold ends while the customer is designing
    if (confirmDialog.open) {
        confirmDialog.close();
    }
    resetDesign();
    clearDesign();
    clearOrder();
    holdBanner.hidden = true;
    showStep('expired');
}

// ---------- Form 1: details (FR3, FR4, FR5) ----------

// Show the address box only when delivery is chosen
infoForm.addEventListener('change', () => {
    const choice = infoForm.querySelector('input[name="fulfillment_type"]:checked').value;
    deliveryFields.hidden = choice !== 'delivery';
    showGetChoice(choice);
});

infoForm.addEventListener('submit', (event) => {
    event.preventDefault();

    const fields = infoForm.elements;
    const info = {
        customer_name: fields.customer_name.value.trim(),
        customer_email: fields.customer_email.value.trim(),
        customer_phone: fields.customer_phone.value.trim(),
        fulfillment_type: infoForm.querySelector('input[name="fulfillment_type"]:checked').value,
        delivery_address: fields.delivery_address.value.trim()
    };

    const errors = [];

    if (info.customer_name === '') {
        errors.push('Please enter your name.');
    }
    if (!EMAIL_PATTERN.test(info.customer_email)) {
        errors.push('Please enter a valid email address.');
    }
    if (!PHONE_PATTERN.test(info.customer_phone)) {
        errors.push('Please enter a valid mobile number, for example 0917 555 0100.');
    }
    if (info.fulfillment_type === 'delivery' && info.delivery_address === '') {
        errors.push('Please enter your delivery address.');
    }

    showErrors(infoErrors, errors);

    if (errors.length > 0) {
        return;
    }

    // Pickup orders never send an address
    if (info.fulfillment_type !== 'delivery') {
        delete info.delivery_address;
    }

    customer = info;
    showStep('model');
    loadModels();
});

// ---------- Form 2: phone model (FR1, FR2, FR11) ----------

// A small case for a model card: the phone's drawing, or the plain case if it has none
function smallCase(drawingKey) {
    const element = document.createElement('div');
    element.className = 'case-mockup';
    element.setAttribute('aria-hidden', 'true');

    const art = document.createElement('div');
    art.className = 'case-mockup__art';
    const frame = document.createElement('img');
    frame.className = 'case-mockup__frame';
    frame.alt = '';
    frame.loading = 'lazy';
    element.append(art, frame);

    applyDrawing(element, drawingKey);

    if (!element.dataset.model) {
        frame.remove();
        const camera = document.createElement('div');
        camera.className = 'case-mockup__camera';
        element.append(camera);
    }

    return element;
}

// Units left of all of a phone's cases together
function unitsLeft(model) {
    return model.cases.reduce((total, item) => total + item.units_available, 0);
}

// Which cases a phone has: "Normal & Magnetic", "Normal Only", or "Magnetic Only"
function caseTypesText(model) {
    const types = model.cases.map((item) => item.case_type);

    if (types.length > 1) {
        return 'Normal & Magnetic';
    }
    return `${CASE_TYPE_LABELS[types[0]]} Only`;
}

// "Only 2 Left" when stock is low, "Sold Out" when there is none
const LOW_STOCK = 2;

// How many columns the model tiles use: everything in one row when it fits, otherwise a count that never
// leaves one card alone on the last row (4 cards: 2 + 2, 5: 3 + 2, 7: 4 + 3)
function columnsFor(count) {
    if (count <= 3) {
        return Math.max(count, 1);
    }

    return [3, 2, 4].find((columns) => count % columns !== 1) ?? 3;
}

// One phone model card; the brand line shows only in search results, where brands are mixed
function modelCard(model, { showBrand }) {
    const left = unitsLeft(model);
    const inStock = left > 0;

    const option = document.createElement('label');
    option.className = 'model-option model-card';

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'model_id';
    radio.value = model.model_id;
    radio.disabled = !inStock;
    radio.checked = chosenModel !== null && String(chosenModel.model_id) === String(model.model_id) && inStock;
    radio.addEventListener('change', () => showChosenModel(model));

    const text = document.createElement('span');
    text.className = 'model-card__text';

    if (showBrand) {
        const brand = document.createElement('span');
        brand.className = 'model-card__brand';
        brand.textContent = model.brand;
        text.append(brand);
    }

    const name = document.createElement('span');
    name.className = 'model-card__name';
    name.textContent = model.model_name;

    // The case types it has; the prices show once the phone is chosen
    const types = document.createElement('span');
    types.className = 'model-card__price';
    types.textContent = caseTypesText(model);

    if (!inStock || left <= LOW_STOCK) {
        const badge = document.createElement('span');
        badge.className = inStock ? 'badge warning' : 'badge neutral';
        badge.textContent = inStock ? `Only ${left} Left` : 'Sold Out';
        types.append(badge);
    }

    text.append(name, types);
    option.append(radio, smallCase(model.drawing_key), text);
    return option;
}

// ---------- Normal or Magnetic ----------

// One choice per case type; a type the phone does not have, or that is sold out, shows but cannot be chosen
function caseTypeChoice(model, type) {
    const item = model.cases.find((entry) => entry.case_type === type);
    const available = item ? item.units_available : 0;

    const option = document.createElement('label');
    option.className = 'choice case-choice';

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'case_type';
    radio.value = type;
    radio.disabled = !item || available === 0;
    radio.checked = Boolean(item) && chosenCase?.product_id === item.product_id;
    radio.addEventListener('change', () => {
        chosenCase = item;
        showChosenCase();
    });

    const title = document.createElement('span');
    title.className = 'case-choice__title';
    title.textContent = `${CASE_TYPE_LABELS[type]} Case`;

    const detail = document.createElement('span');
    detail.className = 'case-choice__detail';

    if (!item) {
        detail.textContent = 'Not Available For This Phone';
    } else {
        detail.textContent = peso.format(item.price);

        if (available <= LOW_STOCK) {
            const badge = document.createElement('span');
            badge.className = available > 0 ? 'badge warning' : 'badge neutral';
            badge.textContent = available > 0 ? `Only ${available} Left` : 'Sold Out';
            detail.append(badge);
        }
    }

    option.append(radio, title, detail);
    return option;
}

// Shows the Normal and Magnetic choices for the chosen phone (hidden until a phone is chosen)
function renderCaseTypes() {
    caseTypeField.hidden = !chosenModel || chosenModel.cases.length === 0;

    if (caseTypeField.hidden) {
        caseTypeList.replaceChildren();
        return;
    }

    caseTypeList.replaceChildren(caseTypeChoice(chosenModel, 'normal'), caseTypeChoice(chosenModel, 'magnetic'));
}

// The phones grouped by brand, brands in A to Z order and phones newest first
function groupByBrand(list) {
    const groups = new Map();
    const sorted = [...list].sort((a, b) => a.brand.localeCompare(b.brand) || a.sort_order - b.sort_order);

    for (const model of sorted) {
        if (!groups.has(model.brand)) {
            groups.set(model.brand, []);
        }
        groups.get(model.brand).push(model);
    }
    return groups;
}

// The brand that is open (null shows the brand tiles)
let openBrand = null;

function brandTile(brand, count) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'brand-tile';
    tile.dataset.brand = brand;

    const name = document.createElement('span');
    name.className = 'brand-tile__name';
    name.textContent = brand;

    const total = document.createElement('span');
    total.className = 'brand-tile__count';
    total.textContent = `${count} ${count === 1 ? 'Model' : 'Models'}`;

    tile.append(name, total);
    tile.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    tile.addEventListener('click', () => openPhones(brand));
    return tile;
}

// A brand with more phones than this gets a heading for each series ("Galaxy S Series", "iPhone 16 Series")
const SERIES_HEADINGS_FROM = 5;

function modelGrid(list, showBrand) {
    const grid = document.createElement('div');
    grid.className = 'model-grid';
    grid.style.setProperty('--cols', String(columnsFor(list.length)));
    grid.append(...list.map((model) => modelCard(model, { showBrand })));
    return grid;
}

// Shows phone cards, in series groups when asked to and there is more than one series
function showModelCards(list, { showBrand, bySeries = false }) {
    const series = [...new Set(list.map((model) => model.series))];

    if (!bySeries || series.length < 2 || list.length < SERIES_HEADINGS_FROM) {
        modelList.replaceChildren(modelGrid(list, showBrand));
        return;
    }

    // Back-to-back series with one phone each share a group, so no card stretches across the row alone
    const groups = [];
    for (const name of series) {
        const phones = list.filter((model) => model.series === name);
        const last = groups.at(-1);
        if (phones.length === 1 && last?.phones.length === last?.names.length) {
            last.names.push(name);
            last.phones.push(...phones);
        } else {
            groups.push({ names: [name], phones });
        }
    }

    modelList.replaceChildren(...groups.map(({ names, phones }) => {
        const group = document.createElement('section');
        group.className = 'model-series';

        const heading = document.createElement('h4');
        heading.textContent = seriesHeading(names);

        group.append(heading, modelGrid(phones, showBrand));
        return group;
    }));
}

// "iPhone 12 Series" + "iPhone 11 Series" reads as "iPhone 12 & 11 Series"
function seriesHeading(names) {
    if (names.length === 1) {
        return names[0];
    }

    const cores = names.map((name) => name.replace(/ Series$/, '').split(' '));
    const first = cores[0][0];
    if (cores.every((words) => words.length > 1 && words[0] === first)) {
        return `${first} ${cores.map((words) => words.slice(1).join(' ')).join(' & ')} Series`;
    }

    return names.join(' & ');
}

// Words people may type that are not in a phone's name: "plus" for "+", and older names
const SEARCH_ALIASES = { 'iphone-air': 'iphone 17 air' };

function searchText(model) {
    return `${model.brand} ${model.model_name} ${model.series} ${SEARCH_ALIASES[model.drawing_key] ?? ''}`
        .toLowerCase()
        .replaceAll('+', ' plus');
}

// Draws the picker: search results while there is a search, one brand's phones when a brand is open
// (or when there is only one brand), and the brand tiles otherwise
function renderPicker() {
    const query = phoneSearch.value.trim().toLowerCase();
    const brands = groupByBrand(models);
    const onlyBrand = brands.size === 1 ? [...brands.keys()][0] : null;

    noMatches.hidden = true;
    pickerHead.hidden = false;
    phoneFieldset.hidden = false;

    if (query !== '') {
        const words = query.split(/\s+/);
        const matches = models.filter((model) => words.every((word) => searchText(model).includes(word)));

        brandView.hidden = true;
        phoneView.hidden = false;
        allBrandsButton.hidden = false;
        phoneViewTitle.textContent = matches.length === 0 ? 'No Phones Found' : `${matches.length} ${matches.length === 1 ? 'Phone' : 'Phones'} Found`;
        phoneViewLegend.textContent = 'Matching phones';
        showModelCards(matches, { showBrand: true });

        // Nothing matched: the card says what they typed and has its own way back, so the heading row is hidden
        if (matches.length === 0) {
            const typed = phoneSearch.value.trim();
            const shown = typed.length > 24 ? `${typed.slice(0, 24)}…` : typed;
            // One sentence per line, each keeping its last words together
            const sentences = [`We don’t have cases for “${shown}” yet.`, 'Check the spelling, or browse by brand.'].map((text) => {
                const line = document.createElement('span');
                line.textContent = text;
                keepLastWordsTogether(line);
                return line;
            });
            noMatchesText.replaceChildren(...sentences);
            pickerHead.hidden = true;
            phoneFieldset.hidden = true;
            noMatches.hidden = false;
        }
        return;
    }

    const brand = onlyBrand ?? openBrand;

    if (brand && brands.has(brand)) {
        brandView.hidden = true;
        phoneView.hidden = false;
        allBrandsButton.hidden = onlyBrand !== null;
        phoneViewTitle.textContent = brand;
        phoneViewLegend.textContent = `${brand} phones`;
        showModelCards(brands.get(brand), { showBrand: false, bySeries: true });
        return;
    }

    openBrand = null;
    phoneView.hidden = true;
    brandView.hidden = false;
    brandList.replaceChildren(...[...brands].map(([name, list]) => brandTile(name, list.length)));
    brandList.style.setProperty('--cols', String(columnsFor(brands.size)));
}

// A quick fade and slide when the picker changes view (a fade only with Reduce Motion)
function slideIn(element, direction) {
    const frames = reduceMotion.matches
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: `translateX(${direction * 16}px)` }, { opacity: 1, transform: 'none' }];
    element.animate(frames, { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
}

function openPhones(brand) {
    openBrand = brand;
    renderPicker();
    slideIn(phoneView, 1);
    phoneViewTitle.focus();
}

// Clears the search and shows the brand tiles
function showAllBrands() {
    const previous = openBrand;
    phoneSearch.value = '';
    openBrand = null;
    renderPicker();
    slideIn(brandView, -1);

    // Focus goes back to the brand the customer came from
    const tile = [...brandList.querySelectorAll('.brand-tile')].find((item) => item.dataset.brand === previous);
    (tile ?? brandList.querySelector('.brand-tile'))?.focus();
}

allBrandsButton.addEventListener('click', showAllBrands);
document.querySelector('#browse-brands').addEventListener('click', showAllBrands);

phoneSearch.addEventListener('input', renderPicker);

// Enter in the search box searches; it must not submit the form and hold a case
phoneSearch.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        event.preventDefault();
    }
});

async function loadModels() {
    modelList.replaceChildren();
    brandList.replaceChildren();
    showErrors(modelErrors, []);

    const { ok, data } = await fetchModels();

    if (!ok) {
        showErrors(modelErrors, [data.error ?? 'Could not load the phone models.']);
        return;
    }

    // Keep the chosen phone only if one of its cases is still in stock, using its fresh details
    if (chosenModel) {
        const fresh = data.find((model) => String(model.model_id) === String(chosenModel.model_id));
        showChosenModel(fresh && unitsLeft(fresh) > 0 ? fresh : null);
    }

    // Coming back to this step opens the brand of the phone already chosen
    openBrand = chosenModel?.brand ?? openBrand;
    renderPicker();
}

document.querySelector('#back-to-info').addEventListener('click', () => {
    showStep('info');
});

modelForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    // The chosen phone stays chosen while the customer looks at other brands or searches
    if (!chosenModel) {
        showErrors(modelErrors, ['Please choose a phone model.']);
        return;
    }

    if (!chosenCase) {
        showErrors(modelErrors, ['Please choose Normal or Magnetic.']);
        return;
    }

    // Stop double clicks from creating two orders
    holdButton.disabled = true;
    const { ok, status, data } = await apiRequest('POST', '/orders', {
        body: { ...customer, product_id: Number(chosenCase.product_id) }
    });
    holdButton.disabled = false;

    if (ok) {
        saveOrder({ orderKey: data.order_key, token: data.order_token, holdExpiresAt: data.hold_expires_at });
        startCountdown(data.hold_expires_at);
        showStep('design');
        return;
    }

    // The chosen model may now be sold out: forget it until the customer picks again
    if (status === 409) {
        showChosenModel(null);
    }

    // Someone took the last unit: show the message and the fresh stock, and stay on Form 2 (FR11)
    if (status === 409) {
        await loadModels();
        showErrors(modelErrors, [data.error]);
        return;
    }

    showErrors(modelErrors, data.errors ?? [data.error ?? 'Could not create the order. Please try again.']);
});

// ---------- Form 3: design (FR6, BR4) ----------

const ALLOWED_TYPES = ['image/png', 'image/jpeg'];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

// The photo must be at least HD, either way up (the same rule the server uses). After that nothing is locked:
// the customer can crop, zoom, move, rotate, flip and stretch it however they like.
const HD_SHORT_SIDE = 720;
const HD_LONG_SIDE = 1280;

// Every design is saved at this height, with the width set by the phone's shape (about 1150 to 1200 pixels),
// so the file sent to the server is always well above HD, however the customer cropped
const OUTPUT_HEIGHT = 2560;

// Each Wider, Narrower, Taller or Shorter press stretches by 10%, between a fifth and five times the size
const STRETCH_STEP = 1.1;
const STRETCH_MIN = 0.2;
const STRETCH_MAX = 5;
const ZOOM_STEP = 0.1;

const designInput = document.querySelector('#design-file');
const designErrors = document.querySelector('#design-errors');
const cropArea = document.querySelector('#crop-area');
const cropImage = document.querySelector('#crop-image');
const cropTools = document.querySelector('.crop-tools');
const rotateInput = document.querySelector('#rotate-angle');
const rotateValue = document.querySelector('#rotate-value');
const finishButton = document.querySelector('#finish-design');
const confirmDialog = document.querySelector('#confirm-design');
const saveButton = document.querySelector('#save-design');
const saveStatus = document.querySelector('#save-status');
const dropzone = document.querySelector('#dropzone');
const confirmCase = confirmDialog.querySelector('.js-case-preview');

let cropper = null;
let fileType = null;
let imageUrl = null;

// The shape of the chosen phone's printable back (width divided by height)
let designRatio = designRatioFor(null);

// A small picture of the finished crop, shown in the dialog and kept for the Your Case panel
let finishedPreview = null;

// Removes the cropper and the picture from the page
// clearFile: false keeps the file box showing the picture that was just chosen
function resetDesign({ clearFile = true } = {}) {
    cropper?.destroy();
    cropper = null;

    if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
        imageUrl = null;
    }

    if (clearFile) {
        designInput.value = '';
    }
    cropArea.hidden = true;
    dropzone.hidden = false;
}

// Loads a picture just to read its real width and height
function readImageSize(url) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = reject;
        image.src = url;
    });
}

// HD in either direction: 1280 x 720 landscape or 720 x 1280 portrait (or bigger)
function isHd({ width, height }) {
    return Math.min(width, height) >= HD_SHORT_SIDE && Math.max(width, height) >= HD_LONG_SIDE;
}

// Keeps an angle between -180° and 180° (270° is the same turn as -90°)
function normalAngle(degrees) {
    const angle = ((degrees % 360) + 540) % 360 - 180;
    return angle === -180 ? 180 : angle;
}

// Shows the angle on the Rotate slider
function showAngle(degrees) {
    rotateInput.value = String(degrees);
    rotateInput.setAttribute('aria-valuetext', `${degrees} degrees`);
    rotateValue.textContent = `${degrees < 0 ? '−' : ''}${Math.abs(degrees)}°`;
}

// Turns the photo to any angle; the slider and the quarter-turn buttons both use this
function turnTo(degrees) {
    const angle = normalAngle(Math.round(degrees));
    cropper.rotateTo(angle);
    showAngle(angle);
}

rotateInput.addEventListener('input', () => {
    if (cropper) {
        turnTo(Number(rotateInput.value));
    }
});

// The stretch and flip tools work on whichever side of the photo is closest to left-right on screen right now,
// so Wider always means wider and Flip always mirrors left to right, even with the photo turned
function screenAxis(axis) {
    const turn = Math.abs(normalAngle(cropper.getData().rotate));
    const sideways = turn > 45 && turn < 135;
    return (axis === 'x') !== sideways ? 'scaleX' : 'scaleY';
}

function stretch(axis, factor) {
    const side = screenAxis(axis);
    const current = cropper.getData()[side];
    const size = Math.min(STRETCH_MAX, Math.max(STRETCH_MIN, Math.abs(current) * factor));
    cropper[side](Math.sign(current) * size);
}

function flip() {
    const side = screenAxis('x');
    cropper[side](-cropper.getData()[side]);
}

const TOOLS = {
    'zoom-out': () => cropper.zoom(-ZOOM_STEP),
    'zoom-in': () => cropper.zoom(ZOOM_STEP),
    'rotate-left': () => turnTo(cropper.getData().rotate - 90),
    'rotate-right': () => turnTo(cropper.getData().rotate + 90),
    flip,
    narrower: () => stretch('x', 1 / STRETCH_STEP),
    wider: () => stretch('x', STRETCH_STEP),
    shorter: () => stretch('y', 1 / STRETCH_STEP),
    taller: () => stretch('y', STRETCH_STEP),
    reset: () => {
        cropper.reset();
        showAngle(0);
    }
};

cropTools.addEventListener('click', (event) => {
    const button = event.target.closest('[data-tool]');

    if (button && cropper) {
        TOOLS[button.dataset.tool]();
    }
});

designInput.addEventListener('change', async () => {
    showErrors(designErrors, []);

    const file = designInput.files[0];

    if (!file) {
        return;
    }

    const errors = [];

    if (!ALLOWED_TYPES.includes(file.type)) {
        errors.push('Please choose a PNG or JPEG picture.');
    }
    if (file.size > MAX_FILE_BYTES) {
        errors.push('Please choose a picture of 10 MB or less.');
    }

    if (errors.length > 0) {
        showErrors(designErrors, errors);
        resetDesign();
        return;
    }

    // A local link to the chosen file, so the picture shows without uploading it
    const url = URL.createObjectURL(file);
    let size;

    try {
        size = await readImageSize(url);
    } catch {
        URL.revokeObjectURL(url);
        showErrors(designErrors, ['This file could not be opened as a picture.']);
        resetDesign();
        return;
    }

    if (!isHd(size)) {
        URL.revokeObjectURL(url);
        showErrors(designErrors, [`This picture is ${size.width} × ${size.height} pixels. Please choose one that is at least HD (1280 × 720), like most phone photos.`]);
        resetDesign();
        return;
    }

    // Clear any earlier picture, but keep this one's name in the file box
    resetDesign({ clearFile: false });
    imageUrl = url;
    fileType = file.type;
    cropImage.src = url;
    dropzone.hidden = true;
    cropArea.hidden = false;

    // Cropper.js is loaded by a plain script tag in order.html, so it is on window.
    // The box has the chosen phone's shape. viewMode 0 lets the photo move past the box's edges (that part prints white),
    // and there is no smallest size, so the customer is never blocked.
    // preview: it draws the crop live onto the case previews that are on screen.
    designRatio = designRatioFor(chosenModel?.drawing_key);
    showAngle(0);
    cropper = new window.Cropper(cropImage, {
        aspectRatio: designRatio,
        viewMode: 0,
        autoCropArea: 0.9,
        dragMode: 'move',
        toggleDragModeOnDblclick: false,
        background: false,
        preview: visibleDesignAreas()
    });
});

// The buttons open the hidden file box, so choosing a photo works with a keyboard too
document.querySelector('#choose-photo').addEventListener('click', () => designInput.click());
document.querySelector('#choose-another').addEventListener('click', () => designInput.click());

// Dropping a photo on the area works like choosing it
dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('is-dragging');
});

dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-dragging');
});

dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-dragging');

    if (event.dataTransfer.files.length > 0) {
        designInput.files = event.dataTransfer.files;
        designInput.dispatchEvent(new Event('change'));
    }
});

// Shows the finished case in the dialog before the customer confirms
finishButton.addEventListener('click', () => {
    finishedPreview = cropper
        .getCroppedCanvas({ height: 640, fillColor: '#fff', imageSmoothingQuality: 'high' })
        .toDataURL('image/jpeg', 0.85);
    showDesign(finishedPreview, [confirmCase.querySelector('.preview-design')]);
    confirmDialog.showModal();
});

document.querySelector('#cancel-save').addEventListener('click', () => {
    confirmDialog.close();
});

function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// Turns the edited photo into a print file in the phone's shape: always 2560 pixels tall, at most 10 MB.
// Anything outside the photo is white.
async function exportDesign() {
    const data = cropper.getData();
    const height = OUTPUT_HEIGHT;
    const width = Math.round(height * designRatio);

    const canvas = cropper.getCroppedCanvas({ width, height, imageSmoothingQuality: 'high', fillColor: '#fff' });
    let blob = await canvasToBlob(canvas, fileType, 0.92);

    // A large PNG can pass 10 MB, so save it as a JPEG instead
    if (blob && blob.size > MAX_FILE_BYTES && fileType === 'image/png') {
        blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
    }

    // What the customer did to the photo, kept with the design for the staff
    const crop = {
        x: Math.round(data.x),
        y: Math.round(data.y),
        width: Math.round(data.width),
        height: Math.round(data.height),
        rotate: data.rotate,
        scaleX: Number(data.scaleX.toFixed(3)),
        scaleY: Number(data.scaleY.toFixed(3)),
        output_width: width,
        output_height: height
    };

    return { blob, crop };
}

// Turns a failed design call into the right screen or message
function handleDesignError(response) {
    if (response.status === 409 && response.data.error === 'This order already has a design.') {
        designSaved();
        return;
    }

    if (response.status === 409) {
        holdEnded();
        return;
    }

    showErrors(designErrors, response.data.errors ?? [response.data.error ?? 'Could not save your design. Please try again.']);
}

function designSaved() {
    const saved = loadOrder();
    saveOrder({ ...saved, designSaved: true });
    resetDesign();

    // The live preview ends with the cropper, so the finished design takes its place on every case
    if (finishedPreview) {
        keepDesign(finishedPreview);
    }
    showPayStep();
}

saveButton.addEventListener('click', async () => {
    const saved = loadOrder();

    if (!saved) {
        confirmDialog.close();
        holdEnded();
        return;
    }

    saveButton.disabled = true;
    saveStatus.textContent = 'Saving your design…';
    showErrors(designErrors, []);

    // A light sweeps across the case in the dialog while it saves, like the machine printing
    const stopPrinting = startPrinting([confirmCase]);

    try {
        const { blob, crop } = await exportDesign();

        if (!blob || blob.size > MAX_FILE_BYTES) {
            showErrors(designErrors, ['Your cropped design is too large to upload. Please try again.']);
            return;
        }

        // 1. Ask the server for a 5-minute upload link for this exact file type and size
        const link = await apiRequest('POST', `/orders/${saved.orderKey}/design/upload-url`, {
            token: saved.token,
            body: { content_type: blob.type, file_size_bytes: blob.size }
        });

        if (!link.ok) {
            handleDesignError(link);
            return;
        }

        // 2. Upload straight to S3; the Content-Type must match the one the link was made for
        let upload = null;

        try {
            upload = await fetch(link.data.upload_url, { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob });
        } catch {
            upload = null;
        }

        if (!upload || !upload.ok) {
            showErrors(designErrors, ['The upload did not go through. Please check your connection and try again.']);
            return;
        }

        // 3. The server downloads the file, checks it, and saves the design (FR6, BR4)
        const save = await apiRequest('POST', `/orders/${saved.orderKey}/design`, {
            token: saved.token,
            body: { s3_key: link.data.s3_key, crop_settings: crop }
        });

        if (!save.ok) {
            handleDesignError(save);
            return;
        }

        designSaved();

    } finally {
        stopPrinting();
        saveButton.disabled = false;
        saveStatus.textContent = '';
        confirmDialog.close();
    }
});

// ---------- Form 4: payment method (FR7, FR13) ----------

const MAX_ATTEMPTS = 3;
const payErrors = document.querySelector('#pay-errors');
const payForm = document.querySelector('#pay-form');
const methodList = document.querySelector('#method-list');
const payButton = document.querySelector('#pay-button');
const paySummary = document.querySelector('#pay-summary');
const payIntro = document.querySelector('.pay-intro');
const summaryModel = document.querySelector('#summary-model');
const summaryGet = document.querySelector('#summary-get');
const summaryTotal = document.querySelector('#summary-total');

// Each payment type's tile: a title, a short line, and the logos it covers (every tile is the same size)
// The server offers only QR Ph and online banking (no e-wallets or cards), so there are two tiles
const PAY_TILES = {
    QR: { title: 'QR Ph', detail: 'Scan with any bank or e-wallet app', logos: [['qrph', 'QR Ph']] },
    ONLINE_BANKING: { title: 'Online Banking', detail: 'BPI and UnionBank', logos: [['bpi', 'BPI'], ['unionbank', 'UnionBank']] }
};

// One payment tile; a type the server offers without a tile here still shows, with its own label and no logos
function payTile(method) {
    const tile = PAY_TILES[method.type] ?? { title: method.label, logos: [] };

    const option = document.createElement('label');
    option.className = 'choice pay-tile';

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'channel_type';
    radio.value = method.type;

    const text = document.createElement('span');
    text.className = 'pay-tile__text';

    const title = document.createElement('span');
    title.className = 'pay-tile__title';
    title.textContent = tile.title;
    text.append(title);

    if (tile.detail) {
        const detail = document.createElement('span');
        detail.className = 'pay-tile__detail';
        detail.textContent = tile.detail;
        text.append(detail);
    }

    option.append(radio, text);

    if (tile.logos.length > 0) {
        const logos = document.createElement('span');
        logos.className = 'pay-tile__logos';

        for (const [file, name] of tile.logos) {
            const logo = document.createElement('img');
            logo.src = `/images/pay/${file}.svg`;
            logo.alt = name;
            logos.append(logo);
        }
        option.append(logos);
    }

    return option;
}

// Fills the Your Case panel from a held order (also after a reload)
async function showHeldOrder(order) {
    if (models.length === 0) {
        await fetchModels();
    }

    // The held case keeps the price it had when it was held, even if the price changed since
    const model = models.find((item) => String(item.model_id) === String(order.model_id));
    chosenModel = model ?? { model_id: order.model_id, model_name: order.model_name, drawing_key: null, cases: [] };
    chosenCase = { product_id: order.product_id, case_type: order.case_type, price: order.price_at_order, units_available: 0 };
    showChosenCase();
    showGetChoice(order.fulfillment_type);
}

// Shows Form 4 with the price, the attempt number, and the payment types PayCools offers right now
async function showPayStep() {
    showStep('pay');
    showErrors(payErrors, []);
    methodList.replaceChildren();
    payButton.disabled = true;

    const saved = loadOrder();
    const [order, methods] = await Promise.all([
        apiRequest('GET', `/orders/${saved.orderKey}`, { token: saved.token }),
        apiRequest('GET', '/payment-methods')
    ]);

    // Could not reach the server: keep the order and let the customer try again
    if (order.status === 0) {
        showStep('offline');
        return;
    }

    // Already paid (for example after pressing Back from PayCools): show the confirmation instead
    if (order.ok && order.data.status !== 'awaiting_payment' && order.data.status !== 'order_expired') {
        window.location.href = '/payment';
        return;
    }

    // Expired, or the 15 minutes are up even if the server hasn't marked it yet (it checks once a minute)
    if (!order.ok || order.data.status !== 'awaiting_payment' || new Date(order.data.hold_expires_at) <= new Date()) {
        holdEnded();
        return;
    }

    await showHeldOrder(order.data);

    // No payment tries left: say so right away, instead of offering tiles that can't be used
    if (order.data.attempts_used >= MAX_ATTEMPTS) {
        showTriesUsed();
        return;
    }

    const attempt = Math.min(order.data.attempts_used + 1, MAX_ATTEMPTS);
    const address = order.data.fulfillment_type === 'delivery' && customer?.delivery_address ? ` · ${customer.delivery_address}` : '';
    summaryModel.textContent = `${order.data.model_name}, ${CASE_TYPE_LABELS[order.data.case_type]} Case`;
    summaryGet.textContent = `${GET_LABELS[order.data.fulfillment_type] ?? GET_LABELS.pickup}${address}`;
    summaryTotal.textContent = peso.format(order.data.price_at_order);
    paySummary.textContent = `Try ${attempt} Of ${MAX_ATTEMPTS}`;

    // Coming back from the payment page: say they can switch, and how many more times
    const changesLeft = MAX_ATTEMPTS - attempt;
    payIntro.textContent = order.data.attempts_used === 0
        ? 'Konti na lang! Check your order, then choose how to pay.'
        : changesLeft === 0
            ? 'Back from the payment page? Choose how to pay. This is your last try for this order.'
            : `Back from the payment page? Choose another way to pay, or the same one again. You can change it ${changesLeft} more ${changesLeft === 1 ? 'time' : 'times'}.`;
    keepLastWordsTogether(payIntro);

    if (!methods.ok) {
        showErrors(payErrors, [methods.data.error ?? 'Could not load the payment methods. Please reload the page.']);
        return;
    }

    for (const method of methods.data.methods) {
        methodList.append(payTile(method));
    }

    payButton.textContent = `Pay ${peso.format(order.data.price_at_order)}`;
    payButton.disabled = false;
}

payForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const chosen = payForm.querySelector('input[name="channel_type"]:checked');

    if (!chosen) {
        showErrors(payErrors, ['Please choose a payment method.']);
        return;
    }

    const saved = loadOrder();
    payButton.disabled = true;

    const { ok, status, data } = await apiRequest('POST', `/orders/${saved.orderKey}/payment`, {
        token: saved.token,
        body: { channel_type: chosen.value }
    });

    if (ok) {
        // Wallet and bank details are entered only on PayCools' page, never on ours (NFR2)
        window.location.href = data.checkout_url;
        return;
    }

    payButton.disabled = false;

    if (status === 409 && data.error === 'This order can no longer be paid.') {
        holdEnded();
        return;
    }

    if (status === 409 && data.error === 'All 3 payment attempts have been used.') {
        showTriesUsed();
        return;
    }

    showErrors(payErrors, [data.error ?? 'Could not start the payment. Please try again.']);
});

// ---------- All payment tries used ----------

const triesErrors = document.querySelector('#tries-errors');
const triesNewOrder = document.querySelector('#tries-new-order');

function showTriesUsed() {
    showErrors(triesErrors, []);
    showStep('tries');
}

// Starting over ends this order first, so its case goes straight back into stock instead of after the 15 minutes
triesNewOrder.addEventListener('click', async () => {
    const saved = loadOrder();
    triesNewOrder.disabled = true;

    const { ok, status, data } = saved
        ? await apiRequest('POST', `/orders/${saved.orderKey}/release`, { token: saved.token })
        : { ok: true, status: 200, data: { result: 'released' } };

    triesNewOrder.disabled = false;

    // PayCools shows the last try was paid after all: show the confirmation
    if (ok && data.result === 'paid') {
        window.location.href = '/payment';
        return;
    }

    // Released, or the order already ended on its own: start fresh at Form 1
    if (ok || (status === 409 && data.error === 'This order can no longer be changed.') || status === 404) {
        // The old order's timer stops, so it can't end the new order's steps later
        clearInterval(countdownTimer);
        holdBanner.hidden = true;
        clearOrder();
        document.querySelector('#start-over').click();
        return;
    }

    showErrors(triesErrors, [data.error ?? 'Could not start a new order. Please try again.']);
});

// ---------- Hold ended ----------

document.querySelector('#start-over').addEventListener('click', () => {
    resetDesign();
    clearDesign();
    customer = null;
    infoForm.reset();
    deliveryFields.hidden = true;
    showChosenModel(null);
    showGetChoice('pickup');
    showStep('info');
});

// ---------- Start: continue a held order after a reload, or begin at Form 1 ----------

async function start() {
    const saved = loadOrder();

    if (saved) {
        const { ok, status, data } = await apiRequest('GET', `/orders/${saved.orderKey}`, { token: saved.token });

        // Could not reach the server: keep the order and let the customer try again
        if (status === 0) {
            showStep('offline');
            return;
        }

        // Already paid: show the confirmation number instead of starting over
        if (ok && data.status !== 'awaiting_payment' && data.status !== 'order_expired') {
            window.location.href = '/payment';
            return;
        }

        if (ok && data.status === 'awaiting_payment' && new Date(data.hold_expires_at) > new Date()) {
            startCountdown(data.hold_expires_at);
            await showHeldOrder(data);
            restoreDesign();

            if (saved.designSaved) {
                showPayStep();
            } else {
                showStep('design');
            }
            return;
        }

        // The hold ran out (marked expired, or the 15 minutes are up): say so, instead of silently starting over
        if (ok && (data.status === 'order_expired' || data.status === 'awaiting_payment')) {
            holdEnded();
            return;
        }

        clearOrder();
    }

    showChosenModel(null);
    showStep('info');
}

// Back from PayCools: some browsers (Safari on iPhone) show the page from memory, exactly as it was left,
// with the Pay button still pressed. Checking the order again shows the right step, timer, and tries left.
window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
        start();
    }
});

document.querySelector('#retry-connection').addEventListener('click', () => {
    start();
});

// The sticky Your Case bar sits just under the header, so it needs the header's height
function measureHeader() {
    const header = document.querySelector('.site-header');
    document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`);
}

measureHeader();
window.addEventListener('resize', measureHeader);

// Plain-text notes keep their last 4 words together, so no line ends with one lonely word
preventLonelyWords('.order-main .note, .hold-note span, .pay-intro, .state-card p, .confirm-design p');

// The panel starts empty ("Choose Your Phone" is in the page); after a reload the held phone shows straight away, without a flip
start();
