const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server');

let server, base, dataDir;
const auth = { Authorization: 'Basic ' + Buffer.from('admin:secret').toString('base64') };

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roseluxe-'));
  server = createApp({ dataDir, adminPassword: 'secret' }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const post = (url, data, cookie) =>
  fetch(base + url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(data), headers: cookie ? { cookie } : {} });
const cookieOf = (res) => res.headers.get('set-cookie')?.split(';')[0];

test('home, categories and product pages render', async () => {
  assert.match(await (await fetch(base + '/')).text(), /Featured/);
  const shoes = await (await fetch(base + '/shop/shoes?sort=price-asc')).text();
  assert.match(shoes, /Leather Ankle Boots/);
  assert.doesNotMatch(shoes, /Satin Wrap Dress/);
  assert.ok(shoes.indexOf('Classic White Sneakers') < shoes.indexOf('Leather Ankle Boots'), 'sorted by price');
  const boots = await (await fetch(base + '/shop/shoes?type=Boots')).text();
  assert.doesNotMatch(boots, /Sneakers<\/h3>/);
  assert.match(await (await fetch(base + '/product/satin-wrap-dress')).text(), /Add to cart/);
  assert.strictEqual((await fetch(base + '/product/nope')).status, 404);
  assert.strictEqual((await fetch(base + '/shop/hats')).status, 404);
});

test('add to cart needs a valid size', async () => {
  const res = await post('/cart/add', { productId: 'satin-wrap-dress', size: '99', qty: '1' });
  assert.strictEqual(res.status, 400);
});

test('cart, checkout and admin order flow', async () => {
  let res = await post('/cart/add', { productId: 'leather-ankle-boots', size: '38', qty: '1' });
  let cookie = cookieOf(res);
  res = await post('/cart/add', { productId: 'satin-wrap-dress', size: 'M', qty: '2' }, cookie);
  cookie = cookieOf(res);

  const cartHtml = await (await fetch(base + '/cart', { headers: { cookie } })).text();
  assert.match(cartHtml, /Cart <span class="count">3<\/span>/);
  assert.match(cartHtml, /\$298\.00/); // 120 + 2*89, free shipping over 150

  // Lower the dress to 1: 209, still free shipping.
  res = await post('/cart/update', { line: '1', qty: '1' }, cookie);
  cookie = cookieOf(res);

  const bad = await post('/checkout', { name: 'Amina' }, cookie);
  assert.strictEqual(bad.status, 400);

  res = await post(
    '/checkout',
    { name: 'Amina <b>', email: 'a@example.com', phone: '123', address: '1 Rose St', city: 'Nairobi', country: 'Kenya' },
    cookie
  );
  assert.strictEqual(res.status, 303);
  const link = res.headers.get('location');
  assert.match(res.headers.get('set-cookie'), /cart=;/);

  const confirmation = await (await fetch(base + link)).text();
  assert.match(confirmation, /Thank you, Amina!/);
  assert.match(confirmation, /Amina &lt;b&gt;/);
  assert.match(confirmation, /\$209\.00/);
  assert.strictEqual((await fetch(base + link.replace(/token=\w+/, 'token=x'))).status, 404);

  assert.strictEqual((await fetch(base + '/admin/orders')).status, 401);
  const list = await (await fetch(base + '/admin/orders', { headers: auth })).text();
  assert.match(list, /RL-1001/);
  res = await fetch(base + '/admin/orders/RL-1001/status', {
    method: 'POST', redirect: 'manual', headers: auth, body: new URLSearchParams({ status: 'shipped' }),
  });
  assert.strictEqual(res.status, 303);
  assert.match(await (await fetch(base + link)).text(), /Status: <strong>Shipped/);
});

test('tampered cart cookie is ignored', async () => {
  const cookie = 'cart=' + Buffer.from(JSON.stringify([['satin-wrap-dress', 'M', -5], ['fake', 'M', 1]])).toString('base64url');
  const html = await (await fetch(base + '/cart', { headers: { cookie } })).text();
  assert.match(html, /Your cart is empty/);
});
