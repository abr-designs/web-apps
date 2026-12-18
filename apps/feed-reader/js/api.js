// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Client for the Feed Reader Worker API.

/** Wrong or missing passphrase. @created Claude (claude-opus-5-5), 2026-12-17 */
export class AuthError extends Error {
  constructor() {
    super('The passphrase was not accepted.');
  }
}

/** Any other non-2xx response, carrying the Worker's error message. @created Claude (claude-opus-5-5), 2026-12-17 */
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function createApi({ baseUrl, passphrase, fetchFn = (...args) => fetch(...args) }) {
  const root = baseUrl.replace(/\/+$/, '');

  // keepalive lets a request finish after the page is hidden or closed.
  async function request(method, path, body, contentType = 'application/json', { keepalive = false } = {}) {
    const headers = { Authorization: `Bearer ${passphrase}` };
    if (body !== undefined) headers['Content-Type'] = contentType;
    const response = await fetchFn(`${root}${path}`, { method, headers, body, keepalive });
    if (response.status === 401) throw new AuthError();
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) throw new ApiError(data?.error ?? `Request failed (${response.status})`, response.status);
    return data;
  }

  return {
    get: (path) => request('GET', path),
    post: (path, body = {}, options) => request('POST', path, JSON.stringify(body), 'application/json', options),
    postText: (path, text) => request('POST', path, text, 'text/xml'),
    del: (path) => request('DELETE', path),
  };
}
