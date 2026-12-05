// casePreview.js: The "Your Case" previews on the order page. Every element with class js-case-preview shows:
// the case drawing for the chosen phone (the iPhone 17 before one is chosen, a plain case for a phone with no drawing),
// the customer's design on it, a flip when the phone changes, and a light that sweeps across while the design is saved.

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// A small copy of the finished design, kept for this tab so the preview survives a reload
const STORE_KEY = 'vclubCasePreview';

// Every phone's case drawing and shape, made by scripts/build-case-drawings.js
import { CASE_SHAPES, CASE_WIDTH, CASE_RIM } from './caseShapes.js';

// The phone shown before one is chosen, and when an order can't be found.
// order.html and payment.html start their previews as this phone too, so the page doesn't change when the script runs.
export const BASE_DRAWING = 'iphone-17';

// The plain case (9:19 with a 3.5% rim on every side) for a phone with no drawing
const PLAIN_CASE_RATIO = 0.93 / (19 / 9 - 0.07);

const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

// undefined until the first phone is shown, then "<drawing key>" or "<drawing key>-magnetic", or null for the plain case
let currentDrawing;

function previews() {
    return [...document.querySelectorAll('.js-case-preview')];
}

// The drawing file for a phone and case type, or null when there is no drawing for that phone
function drawingFile(drawingKey, magnetic) {
    const shape = CASE_SHAPES[drawingKey];

    if (!shape) {
        return null;
    }
    return magnetic && shape.magnetic ? `${drawingKey}-magnetic` : drawingKey;
}

// The shape of a phone's printable back (width divided by height): the design is cropped to exactly this shape
export function designRatioFor(drawingKey) {
    const shape = CASE_SHAPES[drawingKey];
    return shape ? (CASE_WIDTH - CASE_RIM * 2) / (shape.height - CASE_RIM * 2) : PLAIN_CASE_RATIO;
}

// Gives a case element a phone's drawing and shape (the CSS reads --ratio, --r-outer, --r-inner, and --rim),
// or makes it the plain case
export function applyDrawing(element, drawingKey, magnetic = false) {
    const file = drawingFile(drawingKey, magnetic);
    const frame = element.querySelector('.case-mockup__frame');

    if (!file) {
        delete element.dataset.model;
        element.style.removeProperty('--ratio');
        frame?.removeAttribute('src');
        return;
    }

    const shape = CASE_SHAPES[drawingKey];
    element.dataset.model = drawingKey;
    element.style.setProperty('--ratio', `${CASE_WIDTH} / ${shape.height}`);
    element.style.setProperty('--r-outer', String(shape.rOuter));
    element.style.setProperty('--r-inner', String(shape.rInner));
    element.style.setProperty('--rim', String(CASE_RIM / CASE_WIDTH));

    if (frame) {
        frame.src = `/images/cases/${file}.svg`;
    }
}

// Turns the case edge-on, swaps the drawing while it is invisible, then turns it back
async function flip(element, drawingKey, magnetic) {
    element.getAnimations().forEach((animation) => animation.cancel());

    const turnAway = element.animate(
        [{ transform: 'perspective(600px) rotateY(0deg)' }, { transform: 'perspective(600px) rotateY(90deg)' }],
        { duration: 180, easing: EASE_IN_OUT }
    );

    try {
        await turnAway.finished;
    } catch {
        // Cancelled by a newer flip; that flip finishes the job
        return;
    }

    applyDrawing(element, drawingKey, magnetic);
    element.animate(
        [{ transform: 'perspective(600px) rotateY(-90deg)' }, { transform: 'perspective(600px) rotateY(0deg)' }],
        { duration: 260, easing: EASE_OUT }
    );
}

// Shows the case for a phone (by its drawing key) and case type, flipping visible previews to it
export function setModel(drawingKey, magnetic = false) {
    const drawing = drawingKey ? drawingFile(drawingKey, magnetic) : null;

    if (drawing === currentDrawing) {
        return;
    }

    const firstTime = currentDrawing === undefined;
    currentDrawing = drawing;

    for (const element of previews()) {
        const visible = element.offsetParent !== null;

        if (firstTime || !visible || reduceMotion.matches) {
            applyDrawing(element, drawingKey, magnetic);
        } else {
            flip(element, drawingKey, magnetic);
        }
    }
}

// The design areas that are on screen right now (Cropper.js draws its live preview into these)
export function visibleDesignAreas() {
    return previews()
        .filter((element) => element.offsetParent !== null)
        .map((element) => element.querySelector('.preview-design'));
}

// Shows a picture on the given design areas (all of them if none are given)
export function showDesign(url, areas = previews().map((element) => element.querySelector('.preview-design'))) {
    for (const area of areas) {
        const image = document.createElement('img');
        image.src = url;
        image.alt = '';
        area.replaceChildren(image);
    }
}

// Keeps the finished design for this tab and shows it on every preview
export function keepDesign(url) {
    try {
        sessionStorage.setItem(STORE_KEY, url);
    } catch {
        // Storage can be full or blocked; the preview still shows for now
    }
    showDesign(url);
}

// After a reload: shows the kept design, if there is one
export function restoreDesign() {
    let url = null;

    try {
        url = sessionStorage.getItem(STORE_KEY);
    } catch {
        url = null;
    }

    if (url) {
        showDesign(url);
    }
}

// Removes the design from every preview and from this tab (a new order starts empty)
export function clearDesign() {
    try {
        sessionStorage.removeItem(STORE_KEY);
    } catch {
        // Nothing to clean up
    }

    for (const element of previews()) {
        element.querySelector('.preview-design').replaceChildren();
    }
}

// Sweeps a light across the given previews until the returned stop function is called
export function startPrinting(elements = previews()) {
    if (reduceMotion.matches) {
        return () => {};
    }

    const animations = elements.map((element) => element.querySelector('.preview-print span').animate(
        [{ transform: 'translateX(-110%)' }, { transform: 'translateX(110%)' }],
        { duration: 1100, easing: EASE_IN_OUT, iterations: Infinity }
    ));

    return () => animations.forEach((animation) => animation.cancel());
}
