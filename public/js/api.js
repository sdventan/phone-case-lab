// api.js: Small helper for calling the Phone Case Lab server from the browser
// Returns { ok, status, data }; a network failure comes back as status 0 instead of throwing
export async function apiRequest(method, path, { body, token } = {}) {
    const headers = {};

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    // The order token proves this browser created the order
    if (token) {
        headers['X-Order-Token'] = token;
    }

    let response;

    try {
        response = await fetch(path, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body)
        });
    } catch {
        return { ok: false, status: 0, data: { error: 'Could not reach the server. Check your connection and try again.' } };
    }

    let data = {};

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    return { ok: response.ok, status: response.status, data };
}
