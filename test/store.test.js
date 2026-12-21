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
  assert.match(shoes, /Black fur boots/);
  assert.match(shoes, /src="\/images\/shoes\/thumbs\/11-black-fur-boots\.jpg"/);
  assert.doesNotMatch(shoes, /Satin Wrap Dress/);
  assert.ok(shoes.indexOf('Red sneakers') < shoes.indexOf('Black fur boots'), 'sorted by price');
  const boots = await (await fetch(base + '/shop/shoes?type=Boots')).text();
  assert.doesNotMatch(boots, /Sneakers<\/h3>/);
  assert.match(await (await fetch(base + '/product/satin-wrap-dress')).text(), /Add to cart/);
  const flats = await (await fetch(base + '/product/black-bow-ballet-flats')).text();
  assert.match(flats, /09-black-bow-ballet-flats-top\.webp/); // second view in the gallery
  assert.strictEqual((await fetch(base + '/images/shoes/01-red-sneakers.webp')).status, 200);
  assert.strictEqual((await fetch(base + '/product/nope')).status, 404);
  assert.strictEqual((await fetch(base + '/shop/hats')).status, 404);
});

test('add to cart needs a valid size', async () => {
  const res = await post('/cart/add', { productId: 'satin-wrap-dress', size: '99', qty: '1' });
  assert.strictEqual(res.status, 400);
});

test('cart, checkout and admin order flow', async () => {
  let res = await post('/cart/add', { productId: 'black-fur-boots', size: '38', qty: '1' });
  let cookie = cookieOf(res);
  res = await post('/cart/add', { productId: 'satin-wrap-dress', size: 'M', qty: '2' }, cookie);
  cookie = cookieOf(res);

  const cartHtml = await (await fetch(base + '/cart', { headers: { cookie } })).text();
  assert.match(cartHtml, /Cart <span class="count">3<\/span>/);
  assert.match(cartHtml, /Ksh\s*13,500\.00/); // 4500 + 2*4500
  assert.match(cartHtml, /Chosen at checkout/);

  // Lower the dress to 1: 9,000.
  res = await post('/cart/update', { line: '1', qty: '1' }, cookie);
  cookie = cookieOf(res);

  const checkoutHtml = await (await fetch(base + '/checkout', { headers: { cookie } })).text();
  assert.match(checkoutHtml, /Business Plaza, 3rd Floor, B301/);
  assert.match(checkoutHtml, /Karen, Ruiru/);

  const bad = await post('/checkout', { name: 'Amina' }, cookie);
  assert.strictEqual(bad.status, 400);
  // Delivery (not pickup) needs an address.
  const noAddress = await post('/checkout', { name: 'A', email: 'a@example.com', phone: '1', shipping: 'cbd' }, cookie);
  assert.strictEqual(noAddress.status, 400);
  assert.match(await noAddress.text(), /delivery address/);
  const fakeMethod = await post('/checkout', { name: 'A', email: 'a@example.com', phone: '1', shipping: 'free-teleport', address: 'x', city: 'y' }, cookie);
  assert.strictEqual(fakeMethod.status, 400);

  res = await post(
    '/checkout',
    { name: 'Amina <b>', email: 'a@example.com', phone: '123', shipping: 'karen', address: '1 Rose St', city: 'Karen' },
    cookie
  );
  assert.strictEqual(res.status, 303);
  const link = res.headers.get('location');
  assert.match(res.headers.get('set-cookie'), /cart=;/);

  const confirmation = await (await fetch(base + link)).text();
  assert.match(confirmation, /Thank you, Amina!/);
  assert.match(confirmation, /Amina &lt;b&gt;/);
  assert.match(confirmation, /Ksh\s*9,700\.00/); // 9,000 + 700 delivery to Karen
  assert.match(confirmation, /Karen, Ruiru/);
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

test('store pickup is free and needs no address', async () => {
  const res = await post('/cart/add', { productId: 'red-sneakers', size: '40', qty: '1' });
  const cookie = cookieOf(res);
  const done = await post('/checkout', { name: 'Wanjiru', email: 'w@example.com', phone: '0700', shipping: 'pickup' }, cookie);
  assert.strictEqual(done.status, 303);
  const html = await (await fetch(base + done.headers.get('location'))).text();
  assert.match(html, /Pick up from our store/);
  assert.match(html, /data-shipping>Free/);
  assert.match(html, /data-total>Ksh\s*3,500\.00/);
});
