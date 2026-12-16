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

async function submitRequest() {
  const res = await fetch(`${base}/request`, {
    method: 'POST',
    redirect: 'manual',
    body: new URLSearchParams({ name: 'Amina <b>', email: 'a@example.com', type: 'Custom order', message: 'Need size 39 heels' }),
  });
  assert.strictEqual(res.status, 303);
  return res.headers.get('location');
}

test('customer submits a request and sees it via private link', async () => {
  const link = await submitRequest();
  const html = await (await fetch(base + link)).text();
  assert.match(html, /Request RQ-\d{4}/);
  assert.match(html, /Amina &lt;b&gt;/);
  assert.match(html, /Print request/);
  const bad = await fetch(base + link.replace(/token=\w+/, 'token=nope'));
  assert.strictEqual(bad.status, 404);
});

test('admin pages require the password', async () => {
  assert.strictEqual((await fetch(`${base}/admin/requests`)).status, 401);
  assert.strictEqual((await fetch(`${base}/admin/requests`, { headers: auth })).status, 200);
});

test('admin prints a request and uploads a response the customer can download', async () => {
  const link = await submitRequest();
  const id = decodeURIComponent(link.split('/')[2].split('?')[0]);

  const print = await (await fetch(`${base}/admin/requests/${id}/print`, { headers: auth })).text();
  assert.match(print, /window\.print\(\)/);
  assert.match(print, new RegExp(`Customer request ${id}`));

  const form = new FormData();
  form.append('note', 'We can make these for you.');
  form.append('status', 'responded');
  form.append('file', new Blob(['quote details']), 'quote.pdf');
  const up = await fetch(`${base}/admin/requests/${id}/response`, { method: 'POST', body: form, headers: auth, redirect: 'manual' });
  assert.strictEqual(up.status, 303);

  const customer = await (await fetch(base + link)).text();
  assert.match(customer, /We can make these for you\./);
  assert.match(customer, /Download quote\.pdf/);
  const dl = await fetch(`${base}${link}&download=1`);
  assert.strictEqual(await dl.text(), 'quote details');

  const bad = new FormData();
  bad.append('file', new Blob(['x']), 'evil.exe');
  const rejected = await fetch(`${base}/admin/requests/${id}/response`, { method: 'POST', body: bad, headers: auth });
  assert.strictEqual(rejected.status, 400);
});
