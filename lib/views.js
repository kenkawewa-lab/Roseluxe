// Server-rendered HTML pages. Every value from users goes through esc().
const config = require('./config');
const { STATUSES } = require('./orders');

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

const money = (n) => new Intl.NumberFormat(config.locale, { style: 'currency', currency: config.currency }).format(n);
const fmtDate = (iso) => new Date(iso).toLocaleString(config.locale, { dateStyle: 'medium', timeStyle: 'short' });

function layout(title, body, { cartCount = 0, admin = false } = {}) {
  const cats = Object.entries(config.categories)
    .map(([k, label]) => `<a href="/shop/${k}">${esc(label)}</a>`)
    .join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(config.storeName)}</title>
<link rel="stylesheet" href="/styles.css">
</head>
<body>
<header class="site-header">
  <a class="brand" href="/">${esc(config.storeName)}</a>
  <nav>
    <a href="/shop">Shop all</a>${cats}
    ${admin ? '<a href="/admin/orders">Orders</a>' : `<a class="cart-link" href="/cart">Cart${cartCount ? ` <span class="count">${cartCount}</span>` : ''}</a>`}
  </nav>
</header>
<main>${body}</main>
<footer class="site-footer">
  <p>Delivery across Nairobi and all of Kenya · Free pickup at Business Plaza, 3rd Floor, B301</p>
  <p>© ${new Date().getFullYear()} ${esc(config.storeName)}</p>
</footer>
</body>
</html>`;
}

// Cards and the cart use the small thumbnail; product pages use the large photo.
function productImage(p, { large = false } = {}) {
  const src = large ? p.image : p.thumb || p.image;
  return src
    ? `<img src="${esc(src)}" alt="${esc(p.alt || p.name)}" loading="lazy">`
    : `<span class="placeholder">${esc(config.storeName)}<br><small>Photo coming soon</small></span>`;
}

function productCard(p) {
  return `<a class="product" href="/product/${encodeURIComponent(p.id)}">
  <div class="product-img">${productImage(p)}</div>
  <p class="eyebrow">${esc(p.type)}</p>
  <h3>${esc(p.name)}</h3>
  <p class="price">${money(p.price)}</p>
</a>`;
}

function home(featured, ctx) {
  return layout(
    'Home',
    `<section class="hero">
  <h1>Clothes and shoes, made to feel luxe</h1>
  <p>New season pieces, chosen with care.</p>
  <div class="hero-actions">
    <a class="btn" href="/shop/clothes">Shop clothes</a>
    <a class="btn btn-light" href="/shop/shoes">Shop shoes</a>
  </div>
</section>
<h2>Featured</h2>
<section class="grid">${featured.map(productCard).join('')}</section>`,
    ctx
  );
}

function shop({ products, category, types, type, sort }, ctx) {
  const title = category ? config.categories[category] : 'Shop all';
  const base = category ? `/shop/${category}` : '/shop';
  const sortQs = sort ? `sort=${encodeURIComponent(sort)}` : '';
  const typeLinks = types.length
    ? `<nav class="tabs"><a class="${!type ? 'active' : ''}" href="${base}${sortQs ? `?${sortQs}` : ''}">All</a>${types
        .map((t) => `<a class="${t === type ? 'active' : ''}" href="${base}?type=${encodeURIComponent(t)}${sortQs ? `&amp;${sortQs}` : ''}">${esc(t)}</a>`)
        .join('')}</nav>`
    : '';
  const sorts = { '': 'Featured', 'price-asc': 'Price: low to high', 'price-desc': 'Price: high to low' };
  return layout(
    title,
    `<h1>${esc(title)}</h1>
<div class="shop-bar">
  ${typeLinks}
  <form method="get" action="${base}" class="sort">
    ${type ? `<input type="hidden" name="type" value="${esc(type)}">` : ''}
    <select name="sort" onchange="this.form.submit()" aria-label="Sort">${Object.entries(sorts)
      .map(([k, label]) => `<option value="${k}"${k === (sort || '') ? ' selected' : ''}>${label}</option>`)
      .join('')}</select>
    <noscript><button class="btn btn-light">Sort</button></noscript>
  </form>
</div>
${products.length ? `<section class="grid">${products.map(productCard).join('')}</section>` : '<p class="muted">Nothing here yet.</p>'}`,
    ctx
  );
}

function product(p, { error = '' } = {}, ctx) {
  return layout(
    p.name,
    `<p class="crumbs"><a href="/shop/${p.category}">${esc(config.categories[p.category])}</a> / ${esc(p.type)}</p>
<section class="product-page">
  <div class="gallery">
    <div class="product-img large">${productImage(p, { large: true })}</div>
    ${
      (p.images || []).length > 1
        ? `<div class="thumbs">${p.images
            .map((im, i) => `<a href="${esc(im.src)}" data-src="${esc(im.src)}" data-alt="${esc(im.alt)}"${i === 0 ? ' class="active"' : ''}><img src="${esc(im.src)}" alt="" loading="lazy"></a>`)
            .join('')}</div>
<script>
document.querySelectorAll('.thumbs a').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  const main = document.querySelector('.gallery .large img');
  main.src = a.dataset.src; main.alt = a.dataset.alt;
  document.querySelectorAll('.thumbs a').forEach((x) => x.classList.toggle('active', x === a));
}));
</script>`
        : ''
    }
  </div>
  <div>
    <h1>${esc(p.name)}</h1>
    <p class="price big">${money(p.price)}</p>
    <p>${esc(p.description)}</p>
    ${error ? `<div class="alert">${esc(error)}</div>` : ''}
    <form method="post" action="/cart/add" class="form">
      <input type="hidden" name="productId" value="${esc(p.id)}">
      <fieldset class="sizes"><legend>Size</legend>
        ${p.sizes.map((s) => `<label><input type="radio" name="size" value="${esc(s)}" required><span>${esc(s)}</span></label>`).join('')}
      </fieldset>
      <label>Quantity <input type="number" name="qty" value="1" min="1" max="10"></label>
      <button class="btn" type="submit">Add to cart</button>
    </form>
  </div>
</section>`,
    ctx
  );
}

function cartLines(cart, editable) {
  return cart.items
    .map(
      (i, idx) => `<tr>
  <td class="cart-item"><div class="product-img thumb">${productImage(i.product)}</div>
    <div><a href="/product/${encodeURIComponent(i.product.id)}">${esc(i.product.name)}</a><br><span class="muted">Size ${esc(i.size)}</span></div></td>
  <td>${money(i.product.price)}</td>
  <td>${
    editable
      ? `<form method="post" action="/cart/update" class="inline"><input type="hidden" name="line" value="${idx}">
        <input type="number" name="qty" value="${i.qty}" min="0" max="10" aria-label="Quantity"><button class="link">Update</button></form>
        <form method="post" action="/cart/update" class="inline"><input type="hidden" name="line" value="${idx}"><input type="hidden" name="qty" value="0"><button class="link">Remove</button></form>`
      : `× ${i.qty}`
  }</td>
  <td class="num">${money(i.lineTotal)}</td>
</tr>`
    )
    .join('');
}

function totals(t) {
  return `<table class="totals">
<tr><th>Subtotal</th><td class="num">${money(t.subtotal)}</td></tr>
<tr><th>Delivery</th><td class="num" data-shipping>${t.shipping == null ? 'Chosen at checkout' : t.shipping ? money(t.shipping) : 'Free'}</td></tr>
<tr class="grand"><th>Total</th><td class="num" data-total>${money(t.total)}</td></tr>
</table>`;
}

function cartPage(cart, ctx) {
  if (!cart.items.length) {
    return layout('Cart', '<h1>Your cart</h1><p class="muted">Your cart is empty.</p><a class="btn" href="/shop">Start shopping</a>', ctx);
  }
  return layout(
    'Cart',
    `<h1>Your cart</h1>
<table class="list"><thead><tr><th>Item</th><th>Price</th><th>Qty</th><th class="num">Total</th></tr></thead><tbody>${cartLines(cart, true)}</tbody></table>
${totals(cart)}
<div class="toolbar end"><a class="btn btn-light" href="/shop">Keep shopping</a><a class="btn" href="/checkout">Checkout</a></div>`,
    ctx
  );
}

function deliveryOptions(methods, selectedId) {
  return methods
    .map(
      (m) => `<label class="ship-option"><input type="radio" name="shipping" value="${esc(m.id)}" data-price="${m.price}" required${m.id === selectedId ? ' checked' : ''}>
  <span class="ship-name">${esc(m.name)}</span><span class="ship-price">${m.price ? money(m.price) : 'Free'}</span></label>`
    )
    .join('');
}

// Keeps the totals and the button in step with the chosen delivery option.
function checkoutScript(subtotal) {
  const fmt = `new Intl.NumberFormat(${JSON.stringify(config.locale)}, { style: 'currency', currency: ${JSON.stringify(config.currency)} })`;
  return `<script>
(() => {
  const f = ${fmt}, sub = ${Number(subtotal)};
  const form = document.querySelector('form.checkout-form');
  const update = () => {
    const r = form.querySelector('input[name=shipping]:checked');
    if (!r) return;
    const ship = Number(r.dataset.price);
    document.querySelectorAll('[data-shipping]').forEach((el) => (el.textContent = ship ? f.format(ship) : 'Free'));
    document.querySelectorAll('[data-total]').forEach((el) => (el.textContent = f.format(sub + ship)));
    form.querySelector('.address').hidden = r.value === ${JSON.stringify(config.pickupId)};
  };
  form.addEventListener('change', update);
  update();
})();
</script>`;
}

function checkout(cart, { errors = [], values = {}, methods = [] } = {}, ctx) {
  const v = values;
  const field = (name, label, attrs = '') => `<label>${label} <input name="${name}" value="${esc(v[name])}" ${attrs}></label>`;
  return layout(
    'Checkout',
    `<h1>Checkout</h1>
<section class="checkout">
  <form method="post" action="/checkout" class="form checkout-form">
    ${errors.length ? `<div class="alert">${errors.map(esc).join('<br>')}</div>` : ''}
    <h2>Contact</h2>
    ${field('name', 'Full name', 'required maxlength="100" autocomplete="name"')}
    ${field('email', 'Email', 'type="email" required maxlength="200" autocomplete="email"')}
    ${field('phone', 'Phone', 'required maxlength="40" autocomplete="tel"')}
    <h2>Delivery</h2>
    <fieldset class="ship-options"><legend class="muted">Choose where we deliver, or pick up from our store for free.</legend>
      ${deliveryOptions(methods, v.shipping)}
    </fieldset>
    <div class="address">
      <h3>Delivery address</h3>
      ${field('address', 'Street, building or landmark', 'maxlength="200" autocomplete="street-address"')}
      ${field('city', 'Area or town', 'maxlength="100" autocomplete="address-level2"')}
      <p class="muted">Not needed for store pickup.</p>
    </div>
    <label>Order notes (optional) <textarea name="notes" rows="3" maxlength="1000">${esc(v.notes)}</textarea></label>
    <p class="muted">Payment: we'll contact you to confirm payment and delivery after you place your order.</p>
    <button class="btn" type="submit">Place order · <span data-total>${money(cart.total)}</span></button>
  </form>
  <aside>
    <h2>Order summary</h2>
    <table class="list"><tbody>${cartLines(cart, false)}</tbody></table>
    ${totals(cart)}
  </aside>
</section>
${checkoutScript(cart.subtotal)}`,
    ctx
  );
}

function orderSummary(o) {
  const c = o.customer;
  return `<section class="order-cols">
<div><h2>Items</h2>
<table class="list"><thead><tr><th>Item</th><th>Size</th><th>Qty</th><th class="num">Total</th></tr></thead><tbody>
${o.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(i.size)}</td><td>${i.qty}</td><td class="num">${money(i.lineTotal)}</td></tr>`).join('')}
</tbody></table>
${totals(o)}</div>
<div><h2>Delivery</h2>
${o.shippingMethod ? `<p><strong>${esc(o.shippingMethod.name)}</strong></p>` : ''}
<p>${esc(c.name)}${o.shippingMethod?.id === config.pickupId ? '' : [c.address, c.city, c.region, c.postcode, c.country].filter(Boolean).map((x) => `<br>${esc(x)}`).join('')}</p>
<p>${esc(c.email)}<br>${esc(c.phone)}</p>
${o.notes ? `<h3>Notes</h3><p class="message">${esc(o.notes)}</p>` : ''}</div>
</section>`;
}

function orderConfirmation(o, ctx) {
  return layout(
    `Order ${o.id}`,
    `<h1>Thank you, ${esc(o.customer.name.split(' ')[0])}!</h1>
<p>Your order <strong>${esc(o.id)}</strong> was placed on ${esc(fmtDate(o.createdAt))}. Status: <strong>${esc(STATUSES[o.status])}</strong>.</p>
<p class="muted">We'll contact you at ${esc(o.customer.email)} to confirm payment and delivery. Bookmark this page to check your order status.</p>
${orderSummary(o)}`,
    ctx
  );
}

function adminOrders(orders, filter) {
  const tabs = ['all', ...Object.keys(STATUSES)]
    .map((s) => `<a class="${s === filter ? 'active' : ''}" href="/admin/orders${s === 'all' ? '' : `?status=${s}`}">${s === 'all' ? 'All' : STATUSES[s]}</a>`)
    .join('');
  const rows = orders
    .map(
      (o) => `<tr><td><a href="/admin/orders/${encodeURIComponent(o.id)}">${esc(o.id)}</a></td><td>${esc(fmtDate(o.createdAt))}</td>
<td>${esc(o.customer.name)}</td><td>${o.items.reduce((s, i) => s + i.qty, 0)}</td><td class="num">${money(o.total)}</td>
<td><span class="badge badge-${esc(o.status)}">${esc(STATUSES[o.status])}</span></td></tr>`
    )
    .join('');
  return layout(
    'Orders',
    `<h1>Orders</h1><nav class="tabs">${tabs}</nav>
${orders.length ? `<table class="list"><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No orders yet.</p>'}`,
    { admin: true }
  );
}

function adminOrder(o, { saved = false } = {}) {
  return layout(
    `Order ${o.id}`,
    `<div class="toolbar"><a class="btn btn-light" href="/admin/orders">← All orders</a></div>
${saved ? '<div class="alert alert-ok">Status updated.</div>' : ''}
<h1>Order ${esc(o.id)}</h1>
<p class="muted">Placed ${esc(fmtDate(o.createdAt))}</p>
<form method="post" action="/admin/orders/${encodeURIComponent(o.id)}/status" class="inline">
  <label>Status <select name="status">${Object.entries(STATUSES)
    .map(([k, label]) => `<option value="${k}"${k === o.status ? ' selected' : ''}>${label}</option>`)
    .join('')}</select></label>
  <button class="btn">Update status</button>
</form>
${orderSummary(o)}`,
    { admin: true }
  );
}

function notFound(ctx) {
  return layout('Not found', '<h1>Page not found</h1><p><a href="/">Back to the shop</a></p>', ctx);
}

module.exports = { esc, money, home, shop, product, cartPage, checkout, orderConfirmation, adminOrders, adminOrder, notFound };
