import { isIP } from 'node:net';

const LOOPBACK = /^(127\.|::1$|::ffff:127\.)/;

// Public Render traffic passes its Cloudflare edge; direct/local requests do not.
// On a server behind a local reverse proxy (Caddy or nginx on the same machine), set LIBRARY_TRUST_PROXY=1:
// the address the proxy appended to X-Forwarded-For is used, but only for requests that come from the proxy itself.
export function clientAddress(req, render = process.env.RENDER === 'true', trustProxy = process.env.LIBRARY_TRUST_PROXY === '1') {
  const header = req.headers['cf-connecting-ip'];
  const address = typeof header === 'string' ? header.trim() : '';
  if (render && isIP(address)) return address;
  const socket = req.socket.remoteAddress || '';
  if (trustProxy && LOOPBACK.test(socket)) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map(part => part.trim()).filter(Boolean).at(-1);
    if (forwarded && isIP(forwarded)) return forwarded;
  }
  return socket;
}
