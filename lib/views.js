// Server-rendered HTML pages. Every value from users goes through esc().
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

const REQUEST_TYPES = ['Custom order', 'Size or fit question', 'Item availability', 'Return or exchange', 'Other'];
const STATUSES = { new: 'New', in_progress: 'In progress', responded: 'Responded', closed: 'Closed' };

const fmtDate = (iso) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

function layout(title, body, { admin = false } = {}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Roseluxe Collection</title>
<link rel="stylesheet" href="/styles.css">
</head>
<body>
<header class="site-header no-print">
  <a class="brand" href="/">Roseluxe Collection</a>
  <nav>
    <a href="/">Shop</a>
    <a href="/request">Make a request</a>
    ${admin ? '<a href="/admin/requests">Requests</a>' : ''}
  </nav>
</header>
<main>${body}</main>
<footer class="site-footer no-print">© ${new Date().getFullYear()} Roseluxe Collection</footer>
</body>
</html>`;
}

function shop(products) {
  const cards = products
    .map(
      (p) => `<article class="product">
  <div class="product-img">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}">` : '<span>Photo coming soon</span>'}</div>
  <p class="muted">${esc(p.category)}</p>
  <h3>${esc(p.name)}</h3>
  <p class="price">$${Number(p.price).toFixed(2)}</p>
  <a class="btn btn-light" href="/request?item=${encodeURIComponent(p.name)}">Ask about this item</a>
</article>`
    )
    .join('');
  return layout(
    'Shop',
    `<section class="hero"><h1>Clothes and shoes, made to feel luxe</h1>
<p>Can't find your size or want something custom? <a href="/request">Send us a request</a>.</p></section>
<section class="grid">${cards}</section>`
  );
}

function requestForm({ item = '', errors = [], values = {} } = {}) {
  const v = { item, ...values };
  return layout(
    'Make a request',
    `<h1>Make a request</h1>
<p class="muted">Tell us what you need and we'll get back to you with a response.</p>
${errors.length ? `<div class="alert">${errors.map(esc).join('<br>')}</div>` : ''}
<form method="post" action="/request" class="form">
  <label>Your name <input name="name" required maxlength="100" value="${esc(v.name)}"></label>
  <label>Email <input name="email" type="email" required maxlength="200" value="${esc(v.email)}"></label>
  <label>Phone (optional) <input name="phone" maxlength="40" value="${esc(v.phone)}"></label>
  <label>Type of request
    <select name="type">${REQUEST_TYPES.map((t) => `<option${t === v.type ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
  </label>
  <label>Item (optional) <input name="item" maxlength="200" value="${esc(v.item)}"></label>
  <label>Size (optional) <input name="size" maxlength="40" value="${esc(v.size)}"></label>
  <label>Details <textarea name="message" required maxlength="5000" rows="6">${esc(v.message)}</textarea></label>
  <button class="btn" type="submit">Send request</button>
</form>`
  );
}

function detailsTable(r) {
  const rows = [
    ['Reference', r.id],
    ['Date', fmtDate(r.createdAt)],
    ['Status', STATUSES[r.status] || r.status],
    ['Name', r.name],
    ['Email', r.email],
    ['Phone', r.phone],
    ['Type', r.type],
    ['Item', r.item],
    ['Size', r.size],
  ].filter(([, val]) => val);
  return `<table class="details">${rows
    .map(([k, val]) => `<tr><th>${esc(k)}</th><td>${esc(val)}</td></tr>`)
    .join('')}</table>
<h2>Details</h2><p class="message">${esc(r.message)}</p>`;
}

function responseBlock(r, fileUrl) {
  if (!r.response) return '<p class="muted">No response yet.</p>';
  const { note, file, respondedAt } = r.response;
  return `<p class="muted">Responded ${esc(fmtDate(respondedAt))}</p>
${note ? `<p class="message">${esc(note)}</p>` : ''}
${file ? `<p><a class="no-print" href="${fileUrl}">Download ${esc(file.originalName)}</a><span class="print-only">Attached file: ${esc(file.originalName)}</span></p>` : ''}`;
}

// What the customer sees after submitting, and later via their private link.
function customerRequest(r) {
  const link = `/requests/${encodeURIComponent(r.id)}?token=${r.token}`;
  return layout(
    `Request ${r.id}`,
    `<div class="toolbar no-print"><button class="btn btn-light" onclick="window.print()">Print request</button></div>
<h1>Request ${esc(r.id)}</h1>
<p class="no-print muted">Save this page's link to check for our response: <a href="${link}">${esc(link)}</a></p>
${detailsTable(r)}
<h2>Our response</h2>
${responseBlock(r, `${link}&download=1`)}`
  );
}

function adminList(requests, filter) {
  const rows = requests
    .map(
      (r) => `<tr>
  <td><a href="/admin/requests/${encodeURIComponent(r.id)}">${esc(r.id)}</a></td>
  <td>${esc(fmtDate(r.createdAt))}</td>
  <td>${esc(r.name)}</td>
  <td>${esc(r.type)}</td>
  <td><span class="badge badge-${esc(r.status)}">${esc(STATUSES[r.status] || r.status)}</span></td>
</tr>`
    )
    .join('');
  const tabs = ['all', ...Object.keys(STATUSES)]
    .map((s) => `<a class="${s === filter ? 'active' : ''}" href="/admin/requests${s === 'all' ? '' : `?status=${s}`}">${s === 'all' ? 'All' : STATUSES[s]}</a>`)
    .join('');
  return layout(
    'Requests',
    `<h1>Customer requests</h1>
<nav class="tabs no-print">${tabs}</nav>
${requests.length ? `<table class="list"><thead><tr><th>Ref</th><th>Date</th><th>Customer</th><th>Type</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No requests yet.</p>'}`,
    { admin: true }
  );
}

function adminRequest(r, { saved = false, error = '' } = {}) {
  const base = `/admin/requests/${encodeURIComponent(r.id)}`;
  // Saving a response on a new request moves it to "Responded" by default.
  const selected = r.status === 'new' ? 'responded' : r.status;
  const statusOptions = Object.entries(STATUSES)
    .map(([k, label]) => `<option value="${k}"${k === selected ? ' selected' : ''}>${label}</option>`)
    .join('');
  return layout(
    `Request ${r.id}`,
    `<div class="toolbar no-print">
  <a class="btn btn-light" href="/admin/requests">← All requests</a>
  <a class="btn" href="${base}/print" target="_blank">Print request</a>
</div>
${saved ? '<div class="alert alert-ok no-print">Response saved.</div>' : ''}
${error ? `<div class="alert no-print">${esc(error)}</div>` : ''}
<h1>Request ${esc(r.id)}</h1>
${detailsTable(r)}
<h2>Response</h2>
${responseBlock(r, `${base}/response-file`)}
<form class="form no-print" method="post" action="${base}/response" enctype="multipart/form-data">
  <h3>${r.response ? 'Update response' : 'Upload a response'}</h3>
  <label>Message to customer <textarea name="note" rows="5" maxlength="5000">${esc(r.response?.note)}</textarea></label>
  <label>Attach a file (PDF, image, Word or Excel, up to 10 MB)
    <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt">
  </label>
  ${r.response?.file ? '<p class="muted">Choosing a new file replaces the current one.</p>' : ''}
  <label>Status <select name="status">${statusOptions}</select></label>
  <button class="btn" type="submit">Save response</button>
</form>`,
    { admin: true }
  );
}

// Clean, standalone sheet that opens the print dialog right away.
function printSheet(r) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Request ${esc(r.id)}</title>
<link rel="stylesheet" href="/styles.css"></head>
<body class="print-sheet">
<div class="toolbar no-print"><button class="btn" onclick="window.print()">Print</button></div>
<header class="sheet-head"><strong>Roseluxe Collection</strong><span>Customer request ${esc(r.id)}</span></header>
${detailsTable(r)}
<h2>Response</h2>
${responseBlock(r, '#')}
<script>window.addEventListener('load', () => window.print());</script>
</body></html>`;
}

function notFound() {
  return layout('Not found', '<h1>Page not found</h1><p><a href="/">Back to the shop</a></p>');
}

module.exports = { esc, shop, requestForm, customerRequest, adminList, adminRequest, printSheet, notFound, REQUEST_TYPES, STATUSES };
