// The cart lives in a cookie as [[productId, size, qty], ...].
// Prices always come from the catalog on the server, never from the cookie.

const COOKIE = 'cart';
const MAX_QTY = 10;
const MAX_LINES = 30;

function readCart(req) {
  const raw = parseCookies(req.headers.cookie)[COOKIE];
  if (!raw) return [];
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString());
    return Array.isArray(parsed) ? parsed.slice(0, MAX_LINES) : [];
  } catch {
    return [];
  }
}

function writeCart(res, lines) {
  const value = Buffer.from(JSON.stringify(lines.slice(0, MAX_LINES))).toString('base64url');
  res.cookie(COOKIE, value, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 3600 * 1000 });
}

function clearCart(res) {
  res.clearCookie(COOKIE);
}

function addLine(lines, productId, size, qty) {
  const existing = lines.find(([id, s]) => id === productId && s === size);
  if (existing) existing[2] = Math.min(MAX_QTY, existing[2] + qty);
  else lines.push([productId, size, Math.min(MAX_QTY, qty)]);
  return lines;
}

// Turn cookie lines into priced items, dropping anything no longer sold.
// Delivery is added once the shopper picks a shipping method at checkout.
function priceCart(lines, catalog, shippingMethod = null) {
  const items = [];
  for (const [id, size, qty] of lines) {
    const product = catalog.get(id);
    const n = Math.floor(Number(qty));
    if (!product || !product.sizes.includes(size) || !(n > 0)) continue;
    const q = Math.min(MAX_QTY, n);
    items.push({ product, size, qty: q, lineTotal: round(product.price * q) });
  }
  const subtotal = round(items.reduce((s, i) => s + i.lineTotal, 0));
  const shipping = shippingMethod ? shippingMethod.price : null;
  return { items, subtotal, shipping, shippingMethod, total: round(subtotal + (shipping || 0)), count: items.reduce((s, i) => s + i.qty, 0) };
}

function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((p) => p.trim().split('='))
      .filter(([k, v]) => k && v)
      .map(([k, ...v]) => [k, safeDecode(v.join('='))])
  );
}

function safeDecode(v) {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

const round = (n) => Math.round(n * 100) / 100;

module.exports = { readCart, writeCart, clearCart, addLine, priceCart, MAX_QTY };
