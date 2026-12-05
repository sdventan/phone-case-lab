// landing.js: The landing page's case wheel (A), the "Build your case" 3D scroll scene (B), and the footer contact
import { apiRequest } from './api.js';
import { preventLonelyWords } from './text.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

// ---------- Small helpers ----------

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const lerp = (from, to, t) => from + (to - from) * t;

// How far p is through the range from start to end, from 0 to 1
const segment = (p, start, end) => clamp((p - start) / (end - start));

const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2);

// Goes a little past the end, then settles back (follow-through)
const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

// The sticky header's height, shared with the CSS as --header-h
const header = document.querySelector('.site-header');
let headerHeight = 64;

function measureHeader() {
    headerHeight = header.offsetHeight;
    document.documentElement.style.setProperty('--header-h', `${headerHeight}px`);
}

// ---------- A. The case wheel ----------
// Cases sit on a big circle whose center is below the stage. The whole wheel has one rotation, "turn", counted in cases:
// at turn 0 case 0 is at the front, at turn 1 case 1 is, and it keeps counting past the last case.
// Each case's place on the circle comes from that one number, so cases always travel together and never jump on screen.
// A case only moves from one end of the circle to the other at the very back, where it is fully faded out.

const WHEEL_INTERVAL_MS = 3500;

// The spring that moves the wheel toward where it is heading: stiff enough to settle in about 0.7s,
// damped just enough not to bounce, and it keeps its speed when clicks come quickly
const SPRING = 90;
const DAMPING = 19;
const MAX_SPEED = 8; // cases per second, so even a burst of clicks stays easy to follow

// Cases fade out over this much distance past the last visible place, and the front case is this much bigger
const FADE = 0.6;
const FRONT_ZOOM = 0.12;

const hero = document.querySelector('.hero');
const wheel = document.querySelector('#wheel');
const wheelStage = document.querySelector('#wheel-stage');
const wheelItems = [...document.querySelectorAll('.wheel__item')];
const wheelCases = wheelItems.map((item) => item.querySelector('.case-mockup'));
const wheelStatus = document.querySelector('#wheel-status');
const pauseButton = document.querySelector('#wheel-pause');

let geometry = { radius: 600, step: 20, visible: 1 };

// Where the wheel is now, where it is heading, and how fast it is turning
let wheelTurn = 0;
let wheelTarget = 0;
let wheelSpeed = 0;
let spinFrame = 0;
let lastFrameTime = 0;

// Automatic turning stops for Reduce Motion, mouse hover, keyboard focus, a hidden tab,
// the hero being scrolled away, or the Pause button
let paused = reduceMotion.matches;
let hovering = false;
let focused = false;
let heroVisible = true;

// Works out the circle's size from the stage width, so neighbors sit about a case and a bit apart
function measureWheel() {
    const width = wheelStage.clientWidth;
    const wide = width >= 700;
    const caseWidth = wheelCases[0].offsetWidth;
    const radius = Math.max(width * 0.95, 420);
    const neighborOffset = Math.max(caseWidth * 1.25, width * (wide ? 0.21 : 0.3));

    geometry = {
        radius,
        step: Math.asin(Math.min(neighborOffset / radius, 0.9)) * (180 / Math.PI),
        // Wide screens show two cases on each side; phones show one
        visible: wide ? 2 : 1
    };

    wheelItems.forEach((item) => {
        item.style.transformOrigin = `50% ${radius}px`;
    });
}

// Where case i is on the circle right now: 0 is the front, negative is left, positive is right.
// Six cases fill the places from -3 to just under 3; the case at the back (±3) is fully faded out.
function placeOf(index) {
    const count = wheelItems.length;
    let place = (index - wheelTurn) % count;

    if (place < -count / 2) {
        place += count;
    } else if (place >= count / 2) {
        place -= count;
    }
    return place;
}

// Draws every case where the wheel's rotation puts it: only transform and opacity change
function drawWheel() {
    wheelItems.forEach((item, index) => {
        const place = placeOf(index);
        const distance = Math.abs(place);

        item.style.transform = `translateX(-50%) rotate(${place * geometry.step}deg)`;
        item.style.opacity = String(clamp(1 - (distance - geometry.visible) / FADE));
        wheelCases[index].style.transform = `scale(${1 + FRONT_ZOOM * clamp(1 - distance)})`;
    });
}

// The case the wheel is heading to; only it is read by screen readers
function frontIndex() {
    const count = wheelItems.length;
    return ((wheelTarget % count) + count) % count;
}

function markFront() {
    const front = frontIndex();

    wheelItems.forEach((item, index) => {
        item.setAttribute('aria-hidden', index === front ? 'false' : 'true');
    });
}

// One frame of the spring; it stops itself once the wheel has settled
function spin(time) {
    const seconds = Math.min(0.05, (time - lastFrameTime) / 1000 || 1 / 60);
    lastFrameTime = time;

    wheelSpeed += (SPRING * (wheelTarget - wheelTurn) - DAMPING * wheelSpeed) * seconds;
    wheelSpeed = clamp(wheelSpeed, -MAX_SPEED, MAX_SPEED);
    wheelTurn += wheelSpeed * seconds;

    if (Math.abs(wheelTarget - wheelTurn) < 0.0005 && Math.abs(wheelSpeed) < 0.005) {
        wheelTurn = wheelTarget;
        wheelSpeed = 0;
        spinFrame = 0;
        drawWheel();
        return;
    }

    drawWheel();
    spinFrame = requestAnimationFrame(spin);
}

function startSpin() {
    if (!spinFrame) {
        lastFrameTime = performance.now();
        spinFrame = requestAnimationFrame(spin);
    }
}

// Places every case at once, without motion (first load, screen size changes, and Reduce Motion)
function placeWheelInstantly() {
    cancelAnimationFrame(spinFrame);
    spinFrame = 0;
    wheelTurn = wheelTarget;
    wheelSpeed = 0;
    drawWheel();
}

// Turns the wheel one case forward (1) or back (-1); only a button press or swipe is announced to screen readers.
// Quick presses add up, but the wheel never runs more than one full lap ahead of where it is.
function turnWheel(direction, announce) {
    if (Math.abs(wheelTarget + direction - wheelTurn) > wheelItems.length) {
        return;
    }

    wheelTarget += direction;
    markFront();

    // Reduce Motion: the cases swap places with a short fade instead of turning
    if (reduceMotion.matches) {
        placeWheelInstantly();
    } else {
        startSpin();
    }

    if (announce) {
        wheelStatus.textContent = wheelItems[frontIndex()].dataset.name;
    }
}

function setPaused(value) {
    paused = value;
    wheel.classList.toggle('is-paused', paused);
    pauseButton.setAttribute('aria-label', paused ? 'Play the designs' : 'Pause the designs');
}

function setUpWheel() {
    measureWheel();
    markFront();
    placeWheelInstantly();
    setPaused(paused);

    document.querySelector('#wheel-prev').addEventListener('click', () => turnWheel(-1, true));
    document.querySelector('#wheel-next').addEventListener('click', () => turnWheel(1, true));
    pauseButton.addEventListener('click', () => setPaused(!paused));

    wheel.addEventListener('pointerenter', () => {
        hovering = finePointer.matches;
    });
    wheel.addEventListener('pointerleave', () => {
        hovering = false;
    });
    wheel.addEventListener('focusin', () => {
        focused = true;
    });
    wheel.addEventListener('focusout', () => {
        focused = false;
    });

    // Swipe left or right on phones; up and down still scrolls the page (touch-action: pan-y)
    let startX = null;

    wheelStage.addEventListener('pointerdown', (event) => {
        startX = event.clientX;
    });
    wheelStage.addEventListener('pointerup', (event) => {
        if (startX === null) {
            return;
        }
        const distance = event.clientX - startX;
        startX = null;

        if (Math.abs(distance) > 40) {
            turnWheel(distance < 0 ? 1 : -1, true);
        }
    });
    wheelStage.addEventListener('pointercancel', () => {
        startX = null;
    });

    // The hero's wheel and sparkles rest while the hero is off screen, so they never compete with scrolling
    new IntersectionObserver(([entry]) => {
        heroVisible = entry.isIntersecting;
        hero.classList.toggle('is-offscreen', !heroVisible);
    }).observe(hero);

    // The closing band's floating cases and sparkles rest the same way
    const closing = document.querySelector('.closing');

    if (closing) {
        new IntersectionObserver(([entry]) => {
            closing.classList.toggle('is-offscreen', !entry.isIntersecting);
        }).observe(closing);
        closing.classList.add('is-offscreen');
    }

    setInterval(() => {
        if (!paused && !hovering && !focused && heroVisible && !document.hidden) {
            turnWheel(1, false);
        }
    }, WHEEL_INTERVAL_MS);

    reduceMotion.addEventListener('change', () => setPaused(reduceMotion.matches));
}

// ---------- B. Build your case: the 3D scroll scene ----------
// The section is tall and its scene stays pinned on screen. How far the section has scrolled is the "progress" p:
// below 0 the scene is still coming into view, 0 to 1 is the four steps (a quarter each), above 1 it has scrolled past.
// The case eases toward the scroll position each frame, and only transform and opacity change.

const story = document.querySelector('#how');
const scene = story.querySelector('.story__scene');
const storySteps = [...story.querySelectorAll('.story__step')];
const railButtons = [...story.querySelectorAll('.story__rail-btn')];
const railFills = railButtons.map((button) => button.querySelector('.story__rail-fill'));

const caseEl = story.querySelector('.case3d');
const caseBody = story.querySelector('.case3d__body');
const card = story.querySelector('.case3d__card');
const cardLift = story.querySelector('.case3d__lift');
const cropFrame = story.querySelector('.case3d__crop');
const printLight = story.querySelector('.case3d__print span');
const sheen = story.querySelector('.case3d__sheen span');
const floorShadow = story.querySelector('.case3d__shadow');
const floor = story.querySelector('.case3d__floor');

// Step 1 turns the case through these models, swapping at the moment it is edge-on
const MODELS = ['galaxy-s24', 'honor-200', 'iphone-17'];

// Step 1's turn: [progress through the step, total angle]. The case lingers facing you and turns fast through edge-on.
const SPIN = [[0, -24], [0.3, 0], [0.62, 180], [1, 346]];

// Design positions: x and y in % of the design's size, rotation in degrees, and scale
const CARD_START = { x: -45, y: -125, r: -22, s: 0.5 };
const CARD_MISFIT = { x: 8, y: 9, r: -7, s: 0.72 };
const CARD_FIT = { x: 0, y: 0, r: 0, s: 1 };

// Where each rail button jumps: the moment each step's change is complete
const STEP_JUMPS = [0, 0.44, 0.72, 0.93];

// How quickly the case catches up with the scroll position (per 60fps frame)
const FOLLOW = 0.18;

let scrollable = 1;
let target = 0;
let shown = 0;
let running = false;
let lastTime = 0;
let storyNear = false;
const current = { step: 0, model: '', ready: null };

// The case's size in pixels, for working out where it lands on screen
let caseWidth = 1;
let caseHeight = 1;

function measureStory() {
    scrollable = Math.max(1, story.offsetHeight - scene.offsetHeight);
    caseWidth = caseEl.offsetWidth || 1;
    caseHeight = caseEl.offsetHeight || 1;
}

// How far each rounded corner's outline sits in from the sharp corner, as a share of the width
// (the corner radius is about 16% of the width; its outline bulges out most at 45 degrees)
const CORNER_INSET = 0.16 * (1 - Math.SQRT1_2);

// The side wall's depth: 12 outlines, each 0.65% of the width further back
const DEPTH = 0.078;

// Works out where the case lands on screen after the same moves as its CSS transform (the slide, the Z, X and Y
// turns, then the 3D perspective), using math instead of reading the page, so scrolling stays smooth.
// Returns the middle of its outline (in px from the middle of the case's box) and the outline's width.
// The slide up or down does not change where the case is left to right, so it is not needed here.
function caseOnScreen(x, tiltZ, tiltX, faceAngle) {
    const toRad = Math.PI / 180;
    const sinY = Math.sin(faceAngle * toRad);
    const cosY = Math.cos(faceAngle * toRad);
    const sinX = Math.sin(tiltX * toRad);
    const cosX = Math.cos(tiltX * toRad);
    const sinZ = Math.sin(tiltZ * toRad);
    const cosZ = Math.cos(tiltZ * toRad);
    const distance = caseWidth * 6;
    const slide = (x / 100) * caseWidth;

    // The middle of each side, and each rounded corner where it bulges out most
    const halfW = caseWidth / 2;
    const halfH = caseHeight / 2;
    const cornerX = halfW - CORNER_INSET * caseWidth;
    const cornerY = halfH - CORNER_INSET * caseWidth;
    const outline = [[-halfW, 0], [halfW, 0], [0, -halfH], [0, halfH], [-cornerX, -cornerY], [cornerX, -cornerY], [-cornerX, cornerY], [cornerX, cornerY]];

    let left = Infinity;
    let right = -Infinity;

    // The front, and the back of the side wall
    for (const z of [0, -DEPTH * caseWidth]) {
        for (const [px, py] of outline) {
            // rotateY first, then rotateX, then rotateZ (CSS applies the last listed turn first)
            const x1 = px * cosY + z * sinY;
            const z1 = -px * sinY + z * cosY;
            const y2 = py * cosX - z1 * sinX;
            const z2 = py * sinX + z1 * cosX;
            const x3 = x1 * cosZ - y2 * sinZ;

            const screenX = (x3 + slide) * distance / (distance - z2);
            left = Math.min(left, screenX);
            right = Math.max(right, screenX);
        }
    }

    return { middle: (left + right) / 2, width: right - left };
}

// Keeps the floor shadow and the badge centered under the case as it looks on screen.
// The shadow is about 92% of the case's width, and spreads a little wider and lighter when the case lifts.
function placeFloor(x, tiltZ, tiltX, faceAngle, lifted, visible) {
    const { middle, width } = caseOnScreen(x, tiltZ, tiltX, faceAngle);
    const shadowWidth = Math.max(0.55, (width / caseWidth) * 0.92) * (1 + 0.12 * lifted);

    floor.style.transform = `translateX(${middle}px)`;
    floorShadow.style.transform = `scaleX(${shadowWidth})`;
    floorShadow.style.opacity = String(visible * (1 - 0.3 * lifted));
}

function readProgress() {
    return (headerHeight - story.getBoundingClientRect().top) / scrollable;
}

function spinAngle(t) {
    for (let i = 1; i < SPIN.length; i += 1) {
        const [startT, startAngle] = SPIN[i - 1];
        const [endT, endAngle] = SPIN[i];

        if (t <= endT) {
            return lerp(startAngle, endAngle, easeInOut(segment(t, startT, endT)));
        }
    }
    return SPIN[SPIN.length - 1][1];
}

function mixPose(from, to, t) {
    return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), r: lerp(from.r, to.r, t), s: lerp(from.s, to.s, t) };
}

function poseTransform(pose, extraScale = 1) {
    return `translate(${pose.x}%, ${pose.y}%) rotate(${pose.r}deg) scale(${pose.s * extraScale})`;
}

// Class and attribute changes happen only when something actually changes, not every frame
function setStep(step) {
    if (current.step === step) {
        return;
    }
    current.step = step;
    storySteps.forEach((item, i) => item.classList.toggle('is-active', i === step - 1));
    railButtons.forEach((button, i) => {
        if (i === step - 1) {
            button.setAttribute('aria-current', 'step');
        } else {
            button.removeAttribute('aria-current');
        }
    });
}

function setModel(model) {
    if (current.model !== model) {
        current.model = model;
        caseEl.dataset.model = model;
    }
}

function setReady(ready) {
    if (current.ready !== ready) {
        current.ready = ready;
        caseEl.classList.toggle('is-ready', ready);
    }
}

function stepAt(p) {
    if (p < 0.25) {
        return 1;
    }
    if (p < 0.5) {
        return 2;
    }
    return p < 0.75 ? 3 : 4;
}

// Draws the scene at progress p
function renderStory(p) {
    if (reduceMotion.matches) {
        renderStoryStill(p);
        return;
    }

    const t1 = segment(p, 0, 0.25);
    const t2 = segment(p, 0.25, 0.5);
    const t3 = segment(p, 0.5, 0.75);
    const t4 = segment(p, 0.75, 1);
    const enter = easeOut(segment(p, -0.3, 0));

    // 1. Pick your phone: rises into view, then turns through the models along a gentle arc
    let angle = spinAngle(t1) - 50 * (1 - enter);
    let tiltX = lerp(12, 5, t1);
    let tiltZ = lerp(-4, -2, t1);
    let x = Math.sin(t1 * Math.PI * 2) * 6;
    let y = lerp(26, 0, enter) - Math.sin(t1 * Math.PI) * 4;
    let lifted = 0;

    let cardPose = CARD_START;
    let cardOpacity = 0;
    let liftOpacity = 0;
    let cropOpacity = 0;
    let cropScale = 1;
    let sweep = 0;

    // 2. Add your design: the design arrives on an arc but lands too small, off-center, and tilted
    if (p >= 0.25) {
        const arrive = segment(t2, 0.1, 0.75);

        angle = 346 + 24 * easeInOut(t2);
        tiltX = lerp(5, 7, t2);
        tiltZ = lerp(-2, -1, t2);
        x = 0;
        y = -Math.sin(t2 * Math.PI) * 3;

        cardPose = {
            x: lerp(CARD_START.x, CARD_MISFIT.x, easeOut(arrive)),
            y: lerp(CARD_START.y, CARD_MISFIT.y, easeOutBack(arrive)),
            r: lerp(CARD_START.r, CARD_MISFIT.r, easeOutBack(arrive)),
            s: lerp(CARD_START.s, CARD_MISFIT.s, easeOut(arrive))
        };
        cardOpacity = segment(arrive, 0, 0.25);
        liftOpacity = cardOpacity;
    }

    // 3. Crop to fit: the case turns to face you, a crop frame snaps around the design, and both stretch to a perfect fit
    if (p >= 0.5) {
        const face = easeInOut(segment(t3, 0, 0.4));
        const appear = segment(t3, 0, 0.22);
        const fit = easeInOut(segment(t3, 0.3, 0.85));

        angle = 370 - 10 * face;
        tiltX = lerp(7, 0, face);
        tiltZ = lerp(-1, 0, face);
        y = 0;

        cardPose = mixPose(CARD_MISFIT, CARD_FIT, fit);
        cardOpacity = 1;
        liftOpacity = 1 - fit;
        cropOpacity = appear * (1 - segment(t3, 0.88, 1));
        cropScale = lerp(1.18, 1, easeOut(appear));
    }

    // 4. We print it: a light sweeps across, then the case lifts and turns to show its depth
    if (p >= 0.75) {
        lifted = easeInOut(segment(t4, 0.35, 0.9));
        sweep = easeInOut(segment(t4, 0.05, 0.5));

        angle = 360 - 26 * lifted;
        tiltX = 12 * lifted;
        tiltZ = -3 * lifted;
        y = -6 * lifted;

        cardPose = CARD_FIT;
        cardOpacity = 1;
        liftOpacity = 0;
        cropOpacity = 0;
    }

    // The total angle becomes a model plus an angle between -90 and 90; the model swaps when the case is edge-on
    const turns = Math.floor((angle + 90) / 180);
    const faceAngle = angle - turns * 180;

    caseBody.style.transform = `translate3d(${x}%, ${y}%, 0) rotateZ(${tiltZ}deg) rotateX(${tiltX}deg) rotateY(${faceAngle}deg)`;
    sheen.style.transform = `translateX(${-faceAngle * 1.1}%)`;

    placeFloor(x, tiltZ, tiltX, faceAngle, lifted, enter);

    const cardTransform = poseTransform(cardPose);
    card.style.transform = cardTransform;
    card.style.opacity = String(cardOpacity);
    cardLift.style.transform = cardTransform;
    cardLift.style.opacity = String(liftOpacity);
    cropFrame.style.transform = poseTransform(cardPose, cropScale);
    cropFrame.style.opacity = String(cropOpacity);
    printLight.style.transform = `translateX(${lerp(-110, 110, sweep)}%)`;

    railFills.forEach((fill, i) => {
        fill.style.transform = `scaleX(${segment(p, i * 0.25, (i + 1) * 0.25)})`;
    });

    setStep(stepAt(p));
    setModel(MODELS[clamp(turns, 0, MODELS.length - 1)]);
    setReady(p >= 0.75 && t4 >= 0.62);
}

// Reduce Motion: the same four states with no turning, sliding, or sweeping; CSS fades between them
function renderStoryStill(p) {
    const step = stepAt(p);
    const cardTransform = poseTransform(step === 2 ? CARD_MISFIT : CARD_FIT);

    caseBody.style.transform = 'rotateX(6deg) rotateY(-14deg)';
    sheen.style.transform = 'translateX(15%)';
    placeFloor(0, 0, 6, -14, 0, 1);

    card.style.transform = cardTransform;
    card.style.opacity = step >= 2 ? '1' : '0';
    cardLift.style.transform = cardTransform;
    cardLift.style.opacity = step === 2 ? '1' : '0';
    cropFrame.style.transform = poseTransform(CARD_FIT);
    cropFrame.style.opacity = step === 3 ? '1' : '0';
    printLight.style.transform = 'translateX(-110%)';

    railFills.forEach((fill, i) => {
        fill.style.transform = `scaleX(${i < step ? 1 : 0})`;
    });

    setStep(step);
    setModel('iphone-17');
    setReady(step === 4);
}

// One animation frame: move a little closer to the scroll position, the same speed at any frame rate
function tick(now) {
    const elapsed = lastTime ? Math.min(64, now - lastTime) : 16.7;
    lastTime = now;

    target = readProgress();
    shown += (target - shown) * (1 - (1 - FOLLOW) ** (elapsed / 16.7));

    if (Math.abs(target - shown) < 0.0005) {
        shown = target;
    }

    renderStory(shown);

    // Stop when caught up; the next scroll starts it again, so nothing runs while the page is still
    if (shown !== target) {
        requestAnimationFrame(tick);
    } else {
        running = false;
        lastTime = 0;
    }
}

function wakeStory() {
    if (!running && storyNear) {
        running = true;
        requestAnimationFrame(tick);
    }
}

// Draws the scene exactly at the current scroll position (first load, resizing, Reduce Motion changes)
function snapStory() {
    measureHeader();
    measureStory();
    shown = target = readProgress();
    renderStory(shown);
}

function setUpStory() {
    story.classList.add('is-scrub');
    story.classList.toggle('is-reduced', reduceMotion.matches);
    snapStory();

    // Work only while the scene is on or near the screen
    new IntersectionObserver(([entry]) => {
        storyNear = entry.isIntersecting;
        wakeStory();
    }, { rootMargin: '50% 0px' }).observe(story);

    window.addEventListener('scroll', wakeStory, { passive: true });

    reduceMotion.addEventListener('change', () => {
        story.classList.toggle('is-reduced', reduceMotion.matches);
        snapStory();
    });

    // The rail jumps to each step's key moment
    railButtons.forEach((button, i) => {
        button.addEventListener('click', () => {
            const top = window.scrollY + story.getBoundingClientRect().top - headerHeight + STEP_JUMPS[i] * scrollable;
            window.scrollTo({ top, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
        });
    });
}

// ---------- Find us: open or closed right now ----------
// Worked out in Philippine time, so it is right for every visitor whatever their phone's time zone

// Opening hours by day (0 is Sunday): [opening hour, closing hour] in 24-hour time
const HOURS = {
    0: [10, 22],
    1: [11, 21],
    2: [11, 21],
    3: [11, 21],
    4: [11, 21],
    5: [11, 21],
    6: [10, 22]
};

const DAY_NUMBERS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// The day of the week and the minutes since midnight, in Manila
function manilaNow() {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Manila',
        weekday: 'short',
        hour: 'numeric',
        minute: 'numeric',
        hourCycle: 'h23'
    }).formatToParts(new Date());

    const part = (type) => parts.find((item) => item.type === type).value;
    return { day: DAY_NUMBERS[part('weekday')], minutes: Number(part('hour')) * 60 + Number(part('minute')) };
}

// 21 becomes "9 PM", 10 becomes "10 AM"
function hourLabel(hour) {
    const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
    return `${twelveHour} ${hour < 12 ? 'AM' : 'PM'}`;
}

function showOpenStatus() {
    const status = document.querySelector('#open-status');
    const { day, minutes } = manilaNow();
    const [opens, closes] = HOURS[day];

    let text;
    let open = false;

    if (minutes >= opens * 60 && minutes < closes * 60) {
        open = true;
        text = `Open Now · Closes At ${hourLabel(closes)}`;
    } else if (minutes < opens * 60) {
        text = `Closed · Opens At ${hourLabel(opens)}`;
    } else {
        text = `Closed · Opens Tomorrow At ${hourLabel(HOURS[(day + 1) % 7][0])}`;
    }

    document.querySelector('#open-status-text').textContent = text;
    status.classList.toggle('is-closed', !open);
    status.hidden = false;

    // Highlight today's row in the opening hours
    document.querySelectorAll('.find__day').forEach((row) => {
        row.classList.toggle('is-today', row.dataset.days.split(',').map(Number).includes(day));
    });
}

// ---------- Find us: the map ----------
// The Google map (about 1 MB from another site) loads only when someone asks for it, so the page stays fast
// and Google only sees visitors who open the map

const MAP_URL = 'https://www.google.com/maps?q=Ayala+Malls+Fairview+Terraces&ll=14.7363856,121.0601532&z=16&output=embed';

function setUpMap() {
    const button = document.querySelector('#show-map');

    button.addEventListener('click', () => {
        const frame = document.createElement('iframe');
        frame.src = MAP_URL;
        frame.title = 'Map of Ayala Malls Fairview Terraces';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'no-referrer-when-downgrade';

        document.querySelector('#find-map').replaceChildren(frame);
        // Keep keyboard users in the same place: focus moves to the map that replaced the button
        frame.focus({ preventScroll: true });
    });
}

// ---------- Footer ----------

async function showSupport() {
    document.querySelector('#year').textContent = String(new Date().getFullYear());

    const { ok, data } = await apiRequest('GET', '/support');

    if (!ok || !data.email) {
        return;
    }

    // Each part stays whole: "Questions? email" and the phone never split mid-way.
    // On narrow screens the phone moves to its own line and the dot between them is dropped (landing.css)
    const part = (className, text) => {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = text;
        return span;
    };
    const parts = [part('site-footer__part', `Questions? ${data.email}`)];

    if (data.phone) {
        parts.push(part('site-footer__dot', ' · '), part('site-footer__part site-footer__phone', data.phone));
    }

    document.querySelector('#footer-support').replaceChildren(...parts);
}

// ---------- Start ----------

// Every paragraph on the landing page keeps its last 4 words together
preventLonelyWords('.hero__lead, .story__step p, .getting__card p, .faq details p, .closing p');
measureHeader();
setUpWheel();
setUpStory();
showSupport();
showOpenStatus();
setInterval(showOpenStatus, 60 * 1000);
setUpMap();

// Re-measure when the screen size changes (for example turning a phone sideways)
let resizeFrame = 0;

window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
        measureWheel();
        placeWheelInstantly();
        snapStory();
    });
});
