// text.js: Shared text helpers for the customer pages

// How many words at the end of a paragraph always stay on the same line
const KEEP_TOGETHER = 4;

// Joins the last few words with non-breaking spaces, so a wrapped paragraph never ends with one word alone.
// Only plain-text elements are changed; anything with links or bold text inside is left as it is.
export function keepLastWordsTogether(element, count = KEEP_TOGETHER) {
    if (element.children.length > 0) {
        return;
    }

    const words = element.textContent.trim().split(/\s+/);

    if (words.length <= count) {
        return;
    }

    const tail = words.splice(-count).join(' ');
    element.textContent = [...words, tail].join(' ');
}

// Applies keepLastWordsTogether to every element matching the selector
export function preventLonelyWords(selector) {
    document.querySelectorAll(selector).forEach((element) => keepLastWordsTogether(element));
}
