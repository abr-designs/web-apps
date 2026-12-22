// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Response helpers, CORS and passphrase auth.

export const ALLOWED_ORIGINS = ['https://abr-designs.github.io', 'http://localhost:8080', 'http://127.0.0.1:8080'];

/** Thrown by handlers for a 4xx/5xx response with a JSON error body. @created Claude (claude-opus-5-5), 2026-12-17 */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function corsHeaders(request) {
  const origin = request.headers.get('Origin');
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function json(request, status, data) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...corsHeaders(request) } });
}

/** Compares the bearer token with the secret in constant time. @created Claude (claude-opus-5-5), 2026-12-17 */
export function isAuthorized(request, secret) {
  const header = request.headers.get('Authorization') ?? '';
  if (!secret || !header.startsWith('Bearer ')) return false;
  const given = new TextEncoder().encode(header.slice(7));
  const expected = new TextEncoder().encode(secret);
  let diff = given.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ (given[i] ?? 0);
  return diff === 0;
}
