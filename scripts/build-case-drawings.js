// build-case-drawings.js: Draws the clear-case overlay (an SVG) for every phone model, and the Magnetic version where the
// machine sells one. Every drawing shares one style; only each phone's size, corners, camera layout, and color differ.
//
// Run after changing a phone below:  node scripts/build-case-drawings.js
// Writes public/images/cases/<drawing_key>.svg, <drawing_key>-magnetic.svg, and public/js/caseShapes.js
//
// Sizes are each phone's official height and width in mm. Camera parts are measured in mm from the top-left corner of the
// back (the side the design is printed on), worked out from official photos and reviews. They are close, not exact
// print templates. Colors: the camera island is white when the phone comes in white; otherwise it is the phone's
// lightest official color, or the island's own color when it looks the same on every color of that phone.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CASES_DIR = fileURLToPath(new URL('../public/images/cases/', import.meta.url));
const SHAPES_FILE = fileURLToPath(new URL('../public/js/caseShapes.js', import.meta.url));

// Every drawing is 300 units wide; the clear rim is 8 units thick
const WIDTH = 300;
const RIM = 8;

const WHITE = '#FFFFFF';

// ---------- Common camera layouts (in mm, from the top-left corner of the back) ----------

// iPhone 11 and 12: a square island with two lenses one above the other, and the flash to the right
function iphoneStacked(side, lens) {
    const p = 5;
    return {
        islands: [{ x: p, y: p, w: side, h: side, r: side * 0.26 }],
        lenses: [[p + side * 0.28, p + side * 0.28, lens], [p + side * 0.28, p + side * 0.72, lens]],
        flash: [p + side * 0.74, p + side * 0.27, 2.2],
        mic: [p + side * 0.74, p + side * 0.5]
    };
}

// iPhone 13, 14, and 15: a square island with two lenses on a diagonal
function iphoneDiagonal(side, lens) {
    const p = 5;
    return {
        islands: [{ x: p, y: p, w: side, h: side, r: side * 0.27 }],
        lenses: [[p + side * 0.28, p + side * 0.28, lens], [p + side * 0.72, p + side * 0.72, lens]],
        flash: [p + side * 0.74, p + side * 0.26, 2.1],
        mic: [p + side * 0.27, p + side * 0.74]
    };
}

// iPhone Pro models: a large square island with three lenses in a triangle, the flash and the LiDAR sensor
function iphonePro(side, lens) {
    const p = 4.5;
    return {
        islands: [{ x: p, y: p, w: side, h: side, r: side * 0.27 }],
        lenses: [
            [p + side * 0.27, p + side * 0.25, lens],
            [p + side * 0.27, p + side * 0.75, lens],
            [p + side * 0.73, p + side * 0.5, lens]
        ],
        flash: [p + side * 0.75, p + side * 0.17, 2.3],
        sensor: [p + side * 0.75, p + side * 0.83, 2.3]
    };
}

// iPhone 16 and 17: a tall pill with two lenses, and the flash beside it
function iphonePill(lens) {
    return {
        islands: [{ x: 5.5, y: 5.5, w: 15, h: 38.5, r: 7.5 }],
        lenses: [[13, 14.5, lens], [13, 34.5, lens]],
        flash: [28, 13.5, 2.2],
        mic: [28, 19.5]
    };
}

// iPhone 17 Pro and Pro Max: a plateau across the whole top, with the Pro triangle on the left
function iphonePlateau(widthMm, lens) {
    return {
        islands: [{ x: 2.5, y: 2.5, w: widthMm - 5, h: 38, r: 11 }],
        lenses: [[12.5, 12, lens], [12.5, 31, lens], [29, 21.5, lens]],
        flash: [widthMm - 14, 13, 2.4],
        sensor: [widthMm - 14, 30, 2.4]
    };
}

// Samsung Galaxy S: three lenses one above the other with no island, each with its own raised ring
function galaxyS(lens, gap = 12.5) {
    return {
        lenses: [[11, 12.5, lens], [11, 12.5 + gap, lens], [11, 12.5 + gap * 2, lens]],
        flash: [20.5, 12.5, 1.8]
    };
}

// Samsung Galaxy S Ultra: three big lenses in a column, and two smaller lenses beside them
function galaxyUltra() {
    return {
        lenses: [[13, 13.5, 6], [13, 28, 6], [13, 42.5, 6], [26, 21, 4], [26, 35.5, 4]],
        flash: [26, 10, 1.9]
    };
}

// Samsung Galaxy A with the "Key Island": a raised pill holding three lenses
function galaxyKeyIsland(lens = 5.1) {
    return {
        islands: [{ x: 5, y: 5, w: 15.5, h: 43, r: 7.75 }],
        lenses: [[12.75, 12.75, lens], [12.75, 26.5, lens], [12.75, 40.25, lens]],
        flash: [24, 10.5, 1.8]
    };
}

// A tall rounded island with lenses one above the other (Redmi Note 13 style)
function tallIsland(lensSizes, islandWidth = 19) {
    const gap = 13;
    const height = 9 + gap * (lensSizes.length - 1) + 9;
    return {
        islands: [{ x: 5, y: 5, w: islandWidth, h: height, r: islandWidth / 2 }],
        lenses: lensSizes.map((lens, i) => [5 + islandWidth / 2, 14 + gap * i, lens]),
        flash: [5 + islandWidth + 6, 12, 1.9]
    };
}

// ---------- The phones ----------
// key: the drawing key (also phone_model.drawing_key); size: [width, height] in mm; corner: the phone's corner radius in mm
// color: the camera island's color; magnetic: true when the machine sells a Magnetic case for this phone

const PHONES = [
    // Apple
    { key: 'iphone-17', name: 'iPhone 17', size: [71.5, 149.6], corner: 11.5, color: WHITE, magnetic: true, ...iphonePill(6.3) },
    {
        key: 'iphone-air', name: 'iPhone Air', size: [74.7, 156.2], corner: 12, color: WHITE, magnetic: true,
        islands: [{ x: 3, y: 3, w: 68.7, h: 21, r: 10.5 }],
        lenses: [[14, 13.5, 7.2]],
        flash: [29, 13.5, 2.3],
        mic: [35, 13.5]
    },
    { key: 'iphone-17-pro', name: 'iPhone 17 Pro', size: [71.9, 150], corner: 11.5, color: '#E9EAEC', magnetic: true, ...iphonePlateau(71.9, 6.4) },
    { key: 'iphone-17-pro-max', name: 'iPhone 17 Pro Max', size: [78, 163.4], corner: 12, color: '#E9EAEC', magnetic: true, ...iphonePlateau(78, 6.8) },
    { key: 'iphone-16', name: 'iPhone 16', size: [71.6, 147.6], corner: 11, color: WHITE, magnetic: true, ...iphonePill(6.2) },
    { key: 'iphone-16-plus', name: 'iPhone 16 Plus', size: [77.8, 160.9], corner: 12, color: WHITE, magnetic: true, ...iphonePill(6.5) },
    { key: 'iphone-16-pro', name: 'iPhone 16 Pro', size: [71.5, 149.6], corner: 11, color: '#F2F1ED', magnetic: true, ...iphonePro(37, 7) },
    { key: 'iphone-16-pro-max', name: 'iPhone 16 Pro Max', size: [77.6, 163], corner: 12, color: '#F2F1ED', magnetic: true, ...iphonePro(40, 7.5) },
    {
        key: 'iphone-16e', name: 'iPhone 16e', size: [71.5, 146.7], corner: 10.5, color: WHITE, magnetic: true,
        lenses: [[12, 12, 6.3]],
        flash: [23.5, 9.5, 2.1],
        mic: [23.5, 15]
    },
    { key: 'iphone-15', name: 'iPhone 15', size: [71.6, 147.6], corner: 11, color: '#D6E4EA', magnetic: true, ...iphoneDiagonal(31, 6.2) },
    { key: 'iphone-15-plus', name: 'iPhone 15 Plus', size: [77.8, 160.9], corner: 12, color: '#D6E4EA', magnetic: true, ...iphoneDiagonal(33, 6.5) },
    { key: 'iphone-15-pro', name: 'iPhone 15 Pro', size: [70.6, 146.6], corner: 10.5, color: '#F2F1ED', magnetic: true, ...iphonePro(36, 6.8) },
    { key: 'iphone-15-pro-max', name: 'iPhone 15 Pro Max', size: [76.7, 159.9], corner: 11.5, color: '#F2F1ED', magnetic: true, ...iphonePro(39.5, 7.4) },
    { key: 'iphone-14', name: 'iPhone 14', size: [71.5, 146.7], corner: 10.5, color: '#F6F1EA', magnetic: true, ...iphoneDiagonal(30, 6) },
    { key: 'iphone-14-plus', name: 'iPhone 14 Plus', size: [78.1, 160.8], corner: 11.5, color: '#F6F1EA', magnetic: true, ...iphoneDiagonal(32, 6.3) },
    { key: 'iphone-14-pro', name: 'iPhone 14 Pro', size: [71.5, 147.5], corner: 10.5, color: '#EEEEEC', magnetic: false, ...iphonePro(36, 6.9) },
    { key: 'iphone-14-pro-max', name: 'iPhone 14 Pro Max', size: [77.6, 160.7], corner: 11.5, color: '#EEEEEC', magnetic: false, ...iphonePro(39, 7.4) },
    { key: 'iphone-13', name: 'iPhone 13', size: [71.5, 146.7], corner: 10.5, color: '#F6F1EA', magnetic: true, ...iphoneDiagonal(30, 6) },
    { key: 'iphone-13-pro', name: 'iPhone 13 Pro', size: [71.5, 146.7], corner: 10.5, color: '#EEEEEC', magnetic: false, ...iphonePro(35, 6.7) },
    { key: 'iphone-13-pro-max', name: 'iPhone 13 Pro Max', size: [78.1, 160.8], corner: 11.5, color: '#EEEEEC', magnetic: false, ...iphonePro(38, 7.2) },
    { key: 'iphone-12', name: 'iPhone 12', size: [71.5, 146.7], corner: 10.5, color: WHITE, magnetic: false, ...iphoneStacked(27, 5.4) },
    { key: 'iphone-11', name: 'iPhone 11', size: [75.7, 150.9], corner: 11.5, color: WHITE, magnetic: false, ...iphoneStacked(32, 6) },

    // Samsung Galaxy S
    { key: 'galaxy-s25', name: 'Galaxy S25', size: [70.5, 146.9], corner: 9.5, color: '#D3D6DA', magnetic: true, ...galaxyS(5) },
    { key: 'galaxy-s25-plus', name: 'Galaxy S25+', size: [75.8, 158.4], corner: 10, color: '#D3D6DA', magnetic: true, ...galaxyS(5.3, 13) },
    { key: 'galaxy-s25-ultra', name: 'Galaxy S25 Ultra', size: [77.6, 162.8], corner: 8.5, color: '#E9E7E2', magnetic: true, ...galaxyUltra() },
    { key: 'galaxy-s24', name: 'Galaxy S24', size: [70.6, 147], corner: 9.5, color: '#CFD0D2', magnetic: true, ...galaxyS(5) },
    { key: 'galaxy-s24-plus', name: 'Galaxy S24+', size: [75.9, 158.5], corner: 10, color: '#CFD0D2', magnetic: true, ...galaxyS(5.3, 13) },
    { key: 'galaxy-s24-ultra', name: 'Galaxy S24 Ultra', size: [79, 162.3], corner: 4, color: '#A9A8A4', magnetic: true, ...galaxyUltra() },
    { key: 'galaxy-s23', name: 'Galaxy S23', size: [70.9, 146.3], corner: 9.5, color: '#F1EADF', magnetic: false, ...galaxyS(5) },
    { key: 'galaxy-s23-plus', name: 'Galaxy S23+', size: [76.2, 157.8], corner: 10, color: '#F1EADF', magnetic: false, ...galaxyS(5.3, 13) },
    { key: 'galaxy-s23-ultra', name: 'Galaxy S23 Ultra', size: [78.1, 163.4], corner: 6, color: '#F1EADF', magnetic: true, ...galaxyUltra() },
    {
        // The camera plate is a raised panel behind the three lenses
        key: 'galaxy-s22', name: 'Galaxy S22', size: [70.6, 146], corner: 9.5, color: WHITE, magnetic: false,
        islands: [{ x: 4, y: 4.5, w: 15, h: 42, r: 7.5 }],
        lenses: [[11.5, 12.5, 4.8], [11.5, 25.5, 4.8], [11.5, 38.5, 4.8]],
        flash: [22, 12.5, 1.8]
    },
    {
        // "Contour cut": the camera housing runs into the left edge of the phone
        key: 'galaxy-s21', name: 'Galaxy S21', size: [71.2, 151.7], corner: 9.5, color: WHITE, magnetic: false,
        islands: [{ x: 0, y: 3, w: 22, h: 47, r: 8 }],
        lenses: [[11, 12.5, 5], [11, 26.5, 5], [11, 40.5, 5]],
        flash: [25, 12.5, 1.8]
    },

    // Samsung Galaxy A
    { key: 'galaxy-a56', name: 'Galaxy A56', size: [77.5, 162.2], corner: 10.5, color: '#C9CBCD', magnetic: false, ...galaxyKeyIsland(5.3) },
    { key: 'galaxy-a55', name: 'Galaxy A55', size: [77.4, 161.1], corner: 10.5, color: '#D2E4EF', magnetic: false, ...galaxyS(5.3, 13) },
    { key: 'galaxy-a54', name: 'Galaxy A54', size: [76.7, 158.2], corner: 10.5, color: WHITE, magnetic: false, ...galaxyS(5.3, 13) },
    { key: 'galaxy-a36', name: 'Galaxy A36', size: [78.2, 162.9], corner: 10.5, color: WHITE, magnetic: false, ...galaxyKeyIsland(5.3) },
    { key: 'galaxy-a26', name: 'Galaxy A26', size: [77.5, 164], corner: 10.5, color: WHITE, magnetic: false, ...galaxyKeyIsland(5.2) },
    {
        // A square camera island with four lenses in two rows
        key: 'galaxy-a22', name: 'Galaxy A22', size: [73.6, 159.3], corner: 10, color: WHITE, magnetic: false,
        islands: [{ x: 5, y: 5, w: 27, h: 27, r: 6 }],
        lenses: [[11.75, 11.75, 4.6], [25.25, 11.75, 4.6], [11.75, 25.25, 4.6], [25.25, 25.25, 3.4]],
        flash: [11.75, 37, 1.8]
    },
    { key: 'galaxy-a17', name: 'Galaxy A17', size: [77.9, 164.4], corner: 10.5, color: '#C3C5C8', magnetic: false, ...galaxyKeyIsland(5.1) },
    { key: 'galaxy-a16', name: 'Galaxy A16 5G', size: [77.9, 164.4], corner: 10.5, color: '#D6D8DA', magnetic: false, ...galaxyKeyIsland(5.1) },
    { key: 'galaxy-a15', name: 'Galaxy A15', size: [76.8, 160.1], corner: 10.5, color: '#C9DBEC', magnetic: false, ...galaxyS(5, 12.5) },
    { key: 'galaxy-a14', name: 'Galaxy A14', size: [78, 167.7], corner: 10.5, color: '#DADCE0', magnetic: false, ...galaxyS(4.8, 12.5) },
    {
        key: 'galaxy-a06', name: 'Galaxy A06 5G', size: [77.3, 167.3], corner: 10.5, color: '#CCDDEB', magnetic: false,
        islands: [{ x: 5, y: 5, w: 14.5, h: 31, r: 7.25 }],
        lenses: [[12.25, 12.5, 5], [12.25, 28.5, 4.4]],
        flash: [23.5, 10.5, 1.8]
    },

    // Huawei (Honor)
    {
        key: 'honor-200', name: 'Honor 200', size: [74.6, 161.5], corner: 11, color: WHITE, magnetic: false,
        islands: [{ x: 5, y: 5, w: 23, h: 50, r: 11.5 }],
        lenses: [[16.5, 16.5, 8], [16.5, 39.5, 6.5]],
        flash: [33.5, 14, 2]
    },
    {
        // A big round module across the upper middle; its center is black on every color of this phone
        key: 'honor-x9c', name: 'Honor X9c', size: [75.5, 162.8], corner: 11, color: '#A6CFC6', magnetic: false,
        islands: [{ cx: 37.75, cy: 27, r: 20 }, { cx: 37.75, cy: 27, r: 14.5, color: '#1C2128' }],
        lenses: [[31, 24, 5.4], [44.5, 24, 4.2]],
        flash: [37.75, 34.5, 2]
    },

    // Infinix (the camera module is gold on every color)
    {
        key: 'infinix-note-40-pro', name: 'Infinix Note 40 Pro 5G', size: [74.6, 164.3], corner: 10, color: '#D9C08F', magnetic: false,
        islands: [{ x: 5, y: 5, w: 35, h: 30, r: 7 }],
        lenses: [[14, 14, 6.3], [14, 27.5, 4.6], [29, 14, 4.6]],
        halo: [29, 27, 4.2]
    },
    {
        key: 'infinix-zero-30', name: 'Infinix Zero 30 5G', size: [75, 164.5], corner: 10, color: '#D8B983', magnetic: false,
        islands: [{ x: 4, y: 4, w: 46, h: 30, r: 8 }],
        lenses: [[15, 19, 7.2], [32, 12, 4.6], [32, 26, 4.6]],
        flash: [43.5, 12, 2]
    },

    // OPPO
    {
        key: 'oppo-reno13', name: 'OPPO Reno13 5G', size: [74.7, 157.9], corner: 10.5, color: WHITE, magnetic: false,
        islands: [{ x: 5, y: 5, w: 22, h: 40, r: 9 }],
        lenses: [[16, 14.5, 6], [16, 35, 6]],
        flash: [16, 25, 1.6]
    },
    {
        key: 'oppo-reno13-pro', name: 'OPPO Reno13 Pro 5G', size: [76.6, 162.8], corner: 10.5, color: '#DDD3EA', magnetic: false,
        islands: [{ x: 5, y: 5, w: 30, h: 46, r: 12 }],
        lenses: [[14, 15, 6.3], [14, 36, 6.3], [27.5, 15, 4.6]],
        flash: [27.5, 27, 1.8]
    },
    {
        key: 'oppo-a78', name: 'OPPO A78 5G', size: [75.1, 163.8], corner: 10.5, color: '#B9C8E4', magnetic: false,
        lenses: [[13, 14, 7], [13, 32, 7]],
        flash: [24.5, 12, 1.8]
    },

    // Realme
    {
        key: 'realme-13-pro', name: 'Realme 13 Pro 5G', size: [73.9, 161.3], corner: 10.5, color: '#E4D3A2', magnetic: false,
        islands: [{ cx: 36.95, cy: 28, r: 20 }],
        lenses: [[29.5, 26, 7], [45.5, 24, 5]],
        flash: [45.5, 34, 1.8]
    },
    {
        key: 'realme-c63', name: 'Realme C63 / C61', size: [76.7, 167.3], corner: 10.5, color: '#B7CDBF', magnetic: false,
        islands: [{ x: 5, y: 5, w: 33, h: 33, r: 9.5 }],
        lenses: [[14, 14, 5.6], [14, 29, 5.6]],
        flash: [29, 14, 2]
    },

    // Redmi
    {
        key: 'redmi-note-15', name: 'Redmi Note 15', size: [75.4, 164], corner: 10.5, color: '#CFDFEA', magnetic: false,
        islands: [{ x: 5, y: 5, w: 31, h: 31, r: 8.5 }],
        lenses: [[13.5, 13.5, 6], [13.5, 28, 4.6]],
        flash: [27.5, 13, 1.8]
    },
    {
        key: 'redmi-note-14', name: 'Redmi Note 14 4G', size: [76.6, 163.3], corner: 10.5, color: '#D9CFE6', magnetic: false,
        islands: [{ x: 5, y: 5, w: 32, h: 32, r: 8 }],
        lenses: [[14, 14, 6.2], [14, 28.5, 4.6], [28.5, 14, 4.6]],
        flash: [28.5, 28, 1.8]
    },
    { key: 'redmi-note-13', name: 'Redmi Note 13', size: [75.6, 162.2], corner: 10.5, color: '#D3E2EE', magnetic: false, ...tallIsland([5.4, 4.4, 4.4]) },

    // Vivo (a dark round camera ring on every color)
    {
        key: 'vivo-x200', name: 'Vivo X200', size: [74.8, 160.3], corner: 10.5, color: '#2E333B', magnetic: false,
        islands: [{ cx: 37.4, cy: 31, r: 22 }],
        lenses: [[37.4, 21.5, 6.5], [29, 36, 6.5], [45.8, 36, 6.5]],
        flash: [37.4, 45.5, 1.6]
    },
    {
        key: 'vivo-x200-pro', name: 'Vivo X200 Pro', size: [75.9, 162.4], corner: 10.5, color: '#2E333B', magnetic: false,
        islands: [{ cx: 37.95, cy: 32, r: 23.5 }],
        lenses: [[37.95, 21.5, 7], [29, 37.5, 7], [46.9, 37.5, 7]],
        flash: [37.95, 47.5, 1.6]
    }
];

// ---------- Drawing ----------

const round = (n) => Math.round(n * 10) / 10;

// The color halfway between two hex colors (used for the island's soft shading)
function mix(hexA, hexB, amount) {
    const a = hexA.match(/\w\w/g).map((h) => parseInt(h, 16));
    const b = hexB.match(/\w\w/g).map((h) => parseInt(h, 16));
    return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// How light a color is from 0 to 1, so dark islands get light outlines instead of dark ones
function lightness(hex) {
    const [r, g, b] = hex.match(/\w\w/g).map((h) => parseInt(h, 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function islandShape(island, k, grow, attributes) {
    if (island.cx !== undefined) {
        return `<circle cx="${round(island.cx * k)}" cy="${round(island.cy * k)}" r="${round(island.r * k + grow)}" ${attributes}/>`;
    }
    return `<rect x="${round(island.x * k - grow)}" y="${round(island.y * k - grow)}" width="${round(island.w * k + grow * 2)}" height="${round(island.h * k + grow * 2)}" rx="${round(island.r * k + grow)}" ${attributes}/>`;
}

function lens([cx, cy, r], k, liftLip) {
    const x = round(cx * k);
    const y = round(cy * k);
    const lip = liftLip ? `\n  <circle cx="${x}" cy="${y}" r="${round(r * k + 5)}" fill="#FFFFFF" fill-opacity="0.55" stroke="#FFFFFF" stroke-width="3"/>` : '';
    return `${lip}
  <circle cx="${x}" cy="${y}" r="${round(r * k)}" fill="url(#ring)"/>
  <circle cx="${x}" cy="${y}" r="${round(r * k * 0.8)}" fill="#1A2230"/>
  <circle cx="${x}" cy="${y}" r="${round(r * k * 0.65)}" fill="url(#glass)"/>
  <circle cx="${round((cx - r * 0.25) * k)}" cy="${round((cy - r * 0.25) * k)}" r="${round(r * k * 0.15)}" fill="#8FB3FF" opacity="0.55"/>`;
}

// The magnetic ring and the short alignment line under it, as on real magnetic cases (about 56 mm across)
function magneticRing(phone, k, height) {
    const cx = WIDTH / 2;
    const cy = round(height * 0.47);
    const r = round(25 * k);
    const barTop = round(cy + r + 5 * k);
    return `
  <!-- Magnetic ring: the magnets sit inside the case, so the ring shows through the design -->
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="${round(3.2 * k)}"/>
  <circle cx="${cx}" cy="${cy}" r="${round(r + 1.6 * k)}" fill="none" stroke="#0F2A44" stroke-opacity="0.16" stroke-width="1"/>
  <circle cx="${cx}" cy="${cy}" r="${round(r - 1.6 * k)}" fill="none" stroke="#0F2A44" stroke-opacity="0.16" stroke-width="1"/>
  <rect x="${round(cx - 1.6 * k)}" y="${barTop}" width="${round(3.2 * k)}" height="${round(9 * k)}" rx="${round(1.6 * k)}" fill="#FFFFFF" fill-opacity="0.85" stroke="#0F2A44" stroke-opacity="0.16" stroke-width="1"/>`;
}

// Button covers on the rim: Apple's power button is on the right of the screen (the left of the back), Android phones
// have all their buttons on the right of the screen
function buttons(phone, height) {
    const y = (fraction) => round(height * fraction);
    const cover = (x, top, length) => `\n  <rect x="${x}" y="${top}" width="3.5" height="${length}" rx="1.75" fill="#FFFFFF" opacity="0.95"/>`;

    if (phone.key.startsWith('iphone')) {
        return cover(0.5, y(0.27), round(height * 0.11)) + cover(296, y(0.19), round(height * 0.045)) +
            cover(296, y(0.26), round(height * 0.075)) + cover(296, y(0.36), round(height * 0.075));
    }
    return cover(0.5, y(0.2), round(height * 0.12)) + cover(0.5, y(0.36), round(height * 0.07));
}

function drawCase(phone, { magnetic }) {
    const [widthMm, heightMm] = phone.size;
    const k = WIDTH / widthMm;
    const height = Math.round(heightMm * k);
    const outer = round(phone.corner * k + 4);
    const inner = round(outer - RIM);

    const islandTop = phone.color;
    const islandBottom = mix(phone.color, lightness(phone.color) > 0.5 ? '#C9DCEB' : '#000000', 0.18);
    const outline = lightness(phone.color) > 0.5 ? 'stroke="#0F2A44" stroke-opacity="0.15"' : 'stroke="#FFFFFF" stroke-opacity="0.35"';
    const islands = phone.islands ?? [];

    const islandParts = islands.map((island, i) => {
        const fill = island.color ? island.color : 'url(#island)';
        const lip = i === 0 ? `\n  ${islandShape(island, k, 5, 'fill="#FFFFFF" fill-opacity="0.55" stroke="#FFFFFF" stroke-width="3"')}` : '';
        return `${lip}\n  ${islandShape(island, k, 0, `fill="${fill}" ${outline} stroke-width="1"`)}`;
    }).join('');

    // Lenses sitting on the phone's back (no island) get their own raised lip on the case
    const lensParts = (phone.lenses ?? []).map((item) => lens(item, k, islands.length === 0)).join('');

    let extras = '';
    if (phone.flash) {
        const [cx, cy, r] = phone.flash;
        extras += `\n  <circle cx="${round(cx * k)}" cy="${round(cy * k)}" r="${round(r * k + 2)}" fill="#FFFFFF" fill-opacity="0.85" stroke="#FFFFFF" stroke-width="2"/>`;
        extras += `\n  <circle cx="${round(cx * k)}" cy="${round(cy * k)}" r="${round(r * k * 0.6)}" fill="#EDE3C2"/>`;
    }
    if (phone.halo) {
        const [cx, cy, r] = phone.halo;
        extras += `\n  <circle cx="${round(cx * k)}" cy="${round(cy * k)}" r="${round(r * k)}" fill="#1A2230"/>`;
        extras += `\n  <circle cx="${round(cx * k)}" cy="${round(cy * k)}" r="${round(r * k * 0.7)}" fill="none" stroke="#EDE3C2" stroke-width="${round(k * 0.9)}"/>`;
    }
    if (phone.sensor) {
        const [cx, cy, r] = phone.sensor;
        extras += `\n  <circle cx="${round(cx * k)}" cy="${round(cy * k)}" r="${round(r * k)}" fill="#1A2230"/>`;
    }
    if (phone.mic) {
        const [cx, cy] = phone.mic;
        extras += `\n  <circle cx="${round(cx * k)}" cy="${round(cy * k)}" r="2" fill="#0F2A44" fill-opacity="0.35"/>`;
    }

    const title = magnetic ? `${phone.name} (Magnetic)` : phone.name;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}">
  <!-- Clear case overlay for the ${title}: the design shows through the back. Drawn by scripts/build-case-drawings.js; no brand logo -->
  <defs>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.95"/>
      <stop offset="0.5" stop-color="#E6F2FA" stop-opacity="0.7"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0.9"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.4"/>
      <stop offset="0.35" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#F1F4F8"/>
      <stop offset="1" stop-color="#8C97A6"/>
    </linearGradient>
    <linearGradient id="island" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${islandTop}"/>
      <stop offset="1" stop-color="${islandBottom}"/>
    </linearGradient>
    <radialGradient id="glass" cx="0.4" cy="0.35" r="0.7">
      <stop offset="0" stop-color="#2B3A52"/>
      <stop offset="0.55" stop-color="#0B0F17"/>
      <stop offset="1" stop-color="#05070B"/>
    </radialGradient>
  </defs>

  <!-- Shine across the clear back -->
  <rect x="${RIM}" y="${RIM}" width="${WIDTH - RIM * 2}" height="${height - RIM * 2}" rx="${inner}" fill="url(#shine)"/>
${magnetic ? magneticRing(phone, k, height) : ''}
  <!-- Clear rim with a fine outline inside and out -->
  <rect x="4" y="4" width="${WIDTH - 8}" height="${height - 8}" rx="${round(outer - 4)}" fill="none" stroke="url(#rim)" stroke-width="8"/>
  <rect x="0.75" y="0.75" width="${WIDTH - 1.5}" height="${height - 1.5}" rx="${round(outer - 0.75)}" fill="none" stroke="#0F2A44" stroke-opacity="0.18" stroke-width="1.5"/>
  <rect x="8.5" y="8.5" width="${WIDTH - 17}" height="${height - 17}" rx="${round(inner - 0.5)}" fill="none" stroke="#0F2A44" stroke-opacity="0.12"/>

  <!-- Button covers on the rim -->${buttons(phone, height)}

  <!-- Camera: the case's raised lip, then the island and lenses -->${islandParts}${lensParts}${extras}
</svg>
`;
}

// ---------- Write the files ----------

mkdirSync(CASES_DIR, { recursive: true });

const shapes = {};

for (const phone of PHONES) {
    writeFileSync(`${CASES_DIR}${phone.key}.svg`, drawCase(phone, { magnetic: false }));

    if (phone.magnetic) {
        writeFileSync(`${CASES_DIR}${phone.key}-magnetic.svg`, drawCase(phone, { magnetic: true }));
    }

    const height = Math.round(phone.size[1] * (WIDTH / phone.size[0]));
    const outer = phone.corner * (WIDTH / phone.size[0]) + 4;

    // The numbers the page needs: the case's width and height in drawing units, and its corners and rim as shares of
    // the width (the same values as the CSS --ratio, --r-outer, --r-inner, and --rim)
    shapes[phone.key] = {
        height,
        rOuter: Number((outer / WIDTH).toFixed(4)),
        rInner: Number(((outer - RIM) / WIDTH).toFixed(4)),
        magnetic: Boolean(phone.magnetic)
    };
}

writeFileSync(SHAPES_FILE, `// caseShapes.js: Made by scripts/build-case-drawings.js; do not edit by hand.
// Each phone's case drawing: its height when 300 units wide, its outer and inner corners as shares of its width,
// and whether a Magnetic drawing exists. The rim is ${RIM} units on every drawing.
export const CASE_WIDTH = ${WIDTH};
export const CASE_RIM = ${RIM};

export const CASE_SHAPES = ${JSON.stringify(shapes, null, 4)};
`);

const magneticCount = PHONES.filter((phone) => phone.magnetic).length;
console.log(`Drew ${PHONES.length} cases and ${magneticCount} Magnetic cases in public/images/cases/, and wrote public/js/caseShapes.js.`);
