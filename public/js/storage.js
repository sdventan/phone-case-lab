// storage.js: Keeps the customer's order in this browser tab (survives a reload or the trip to PayCools, not closing the tab)
const STORAGE_KEY = 'vclubOrder';

export function saveOrder(order) {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(order));
}

export function loadOrder() {
    try {
        return JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    } catch {
        return null;
    }
}

export function clearOrder() {
    sessionStorage.removeItem(STORAGE_KEY);
}
