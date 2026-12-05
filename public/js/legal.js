// legal.js: The Privacy Policy and Terms Of Service.
// Both documents live in /legal.html. On other pages, links to /legal.html#privacy or #terms open them in a large
// dialog instead of leaving the page: tabs switch between the two, a contents list jumps to each section,
// and /#privacy or /#terms opens the dialog straight away. Without JavaScript, the links simply open /legal.html.
import { apiRequest } from './api.js';
import { keepLastWordsTogether } from './text.js';

const DOCS = ['privacy', 'terms'];
const isLegalPage = document.body.classList.contains('legal-page');

// The support email goes into each document's Contact Us section
async function fillSupportEmail(root) {
    const { ok, data } = await apiRequest('GET', '/support');

    if (!ok || !data.email) {
        return;
    }

    for (const link of root.querySelectorAll('.js-support-email')) {
        link.href = `mailto:${data.email}`;
        link.textContent = data.email;
    }
}

// Paragraphs and list items keep their last 4 words together, so no line ends with one word alone
function preventLonelyWords(root) {
    root.querySelectorAll('.legal-doc p, .legal-doc li').forEach((element) => keepLastWordsTogether(element));
}

// ---------- The standalone page (/legal.html) ----------

if (isLegalPage) {
    preventLonelyWords(document);
    fillSupportEmail(document);
}

// ---------- The dialog on every other page ----------

let dialog = null;
let articles = null;
let opener = null;
let current = 'privacy';

// Loads the two documents from /legal.html once
async function loadArticles() {
    if (articles) {
        return articles;
    }

    const response = await fetch('/legal.html');
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');

    articles = {};
    for (const doc of DOCS) {
        articles[doc] = document.importNode(page.getElementById(doc), true);
        // The dialog has its own ids, so the page's never repeat
        articles[doc].id = `legal-${doc}`;
    }
    return articles;
}

function icon(path) {
    return `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function buildDialog() {
    dialog = document.createElement('dialog');
    dialog.className = 'legal-dialog';
    dialog.setAttribute('aria-label', 'Privacy Policy And Terms Of Service');
    dialog.innerHTML = `
        <div class="legal-dialog__bar">
            <div class="legal-tabs" role="tablist" aria-label="Legal documents">
                <button type="button" class="legal-tab" role="tab" id="legal-tab-privacy" aria-controls="legal-panel" data-doc="privacy">Privacy Policy</button>
                <button type="button" class="legal-tab" role="tab" id="legal-tab-terms" aria-controls="legal-panel" data-doc="terms">Terms Of Service</button>
            </div>
            <button type="button" class="legal-close" aria-label="Close">${icon('M6 6l12 12M18 6 6 18')}</button>
        </div>
        <div class="legal-dialog__body">
            <nav class="legal-toc" aria-label="On this page">
                <p class="legal-toc__title">On This Page</p>
                <ol class="legal-toc__list"></ol>
            </nav>
            <label class="legal-jump">
                <span class="visually-hidden">Jump to a section</span>
                <select class="legal-jump__select"></select>
            </label>
            <div class="legal-dialog__content" id="legal-panel" role="tabpanel" tabindex="-1"></div>
        </div>`;
    document.body.append(dialog);

    const tabs = [...dialog.querySelectorAll('.legal-tab')];

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => showDoc(tab.dataset.doc));

        // Left and right arrows move between the two tabs
        tab.addEventListener('keydown', (event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
                return;
            }
            event.preventDefault();
            const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
            next.focus();
            showDoc(next.dataset.doc);
        });
    });

    dialog.querySelector('.legal-close').addEventListener('click', () => dialog.close());

    // A click on the dimmed area outside the dialog closes it
    dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) {
            return;
        }
        const box = dialog.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        if (!inside) {
            dialog.close();
        }
    });

    // Phones: the section menu jumps to the chosen section
    dialog.querySelector('.legal-jump__select').addEventListener('change', (event) => {
        jumpTo(event.target.value);
    });

    // Closing clears #privacy or #terms from the address and puts focus back on the link that opened it
    dialog.addEventListener('close', () => {
        if (DOCS.includes(location.hash.slice(1))) {
            history.replaceState(null, '', location.pathname + location.search);
        }
        opener?.focus();
        opener = null;
    });
}

// Scrolls the document to one of its sections, without changing the page's address
function jumpTo(sectionId) {
    const content = dialog.querySelector('.legal-dialog__content');
    const section = content.querySelector(`[data-section="${sectionId}"]`);

    if (section) {
        // Focus first: moving focus during a smooth scroll would stop the scroll partway
        section.querySelector('h3')?.focus({ preventScroll: true });

        // The browser scrolls the document so the section starts just below the top (its scroll-margin in legal.css)
        section.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
}

// Shows one document: its tab is selected, and its sections fill the contents list and the phone menu
function showDoc(doc) {
    current = doc;
    const article = articles[doc];
    const content = dialog.querySelector('.legal-dialog__content');

    for (const tab of dialog.querySelectorAll('.legal-tab')) {
        const selected = tab.dataset.doc === doc;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
    }

    content.setAttribute('aria-labelledby', `legal-tab-${doc}`);
    content.replaceChildren(article);
    content.scrollTop = 0;

    const list = dialog.querySelector('.legal-toc__list');
    const select = dialog.querySelector('.legal-jump__select');
    list.replaceChildren();
    select.replaceChildren(new Option('Jump To A Section', ''));

    for (const section of article.querySelectorAll('section')) {
        // The section ids come from /legal.html; inside the dialog they are kept as data, so ids never repeat
        const sectionId = section.dataset.section ?? section.id;
        section.dataset.section = sectionId;
        section.removeAttribute('id');

        const heading = section.querySelector('h3');
        heading.removeAttribute('id');
        heading.tabIndex = -1;
        section.removeAttribute('aria-labelledby');

        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = `/legal.html#${sectionId}`;
        link.textContent = heading.textContent;
        // Short entries stay on one line; longer ones keep their last 4 words together
        if (heading.textContent.trim().split(/\s+/).length <= 4) {
            link.style.whiteSpace = 'nowrap';
        } else {
            keepLastWordsTogether(link);
        }
        link.addEventListener('click', (event) => {
            event.preventDefault();
            jumpTo(sectionId);
        });
        item.append(link);
        list.append(item);

        select.append(new Option(heading.textContent, sectionId));
    }

    if (DOCS.includes(location.hash.slice(1))) {
        history.replaceState(null, '', `#${doc}`);
    }
}

// Opens the dialog on one document
async function openLegal(doc, from = null) {
    await loadArticles();

    if (!dialog) {
        buildDialog();
        for (const article of Object.values(articles)) {
            article.querySelectorAll('p, li').forEach((element) => keepLastWordsTogether(element));
            // The dialog shows its own tabs, so the document's title heading is only for screen readers
            article.querySelector('h2')?.classList.add('visually-hidden');
            fillSupportEmail(article);
        }
    }

    opener = from;
    history.replaceState(null, '', `#${doc}`);
    showDoc(doc);

    if (!dialog.open) {
        dialog.showModal();
    }
    dialog.querySelector(`#legal-tab-${doc}`).focus();
}

if (!isLegalPage) {
    // Any link to /legal.html#privacy or #terms opens the dialog instead of a new page
    document.addEventListener('click', (event) => {
        const link = event.target.closest('a[href^="/legal.html#"]');

        if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
            return;
        }

        const doc = link.hash.slice(1);
        if (DOCS.includes(doc)) {
            event.preventDefault();
            openLegal(doc, link);
        }
    });

    // /#privacy or /#terms opens the dialog when the page loads, and when the address changes to one of them
    const openFromAddress = () => {
        const doc = location.hash.slice(1);
        if (DOCS.includes(doc)) {
            openLegal(doc);
        }
    };

    window.addEventListener('hashchange', openFromAddress);
    openFromAddress();
}
