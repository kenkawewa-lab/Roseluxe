const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const config = require('./lib/config');
const views = require('./lib/views');
const { OrderStore, FileBackend, defaultBackend, STATUSES } = require('./lib/orders');
const cart = require('./lib/cart');

function loadCatalog() {
  const list = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'products.json'), 'utf8'));
  return new Map(list.map((p) => [p.id, p]));
}

function createApp({
  dataDir,
  adminPassword = process.env.ADMIN_PASSWORD,
} = {}) {
  const catalog = loadCatalog();
  const products = [...catalog.values()];
  const shippingMethods = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'shipping.json'), 'utf8'));
  const orders = new OrderStore(
    dataDir ? new FileBackend(dataDir) : defaultBackend(process.env.DATA_DIR || path.join(__dirname, 'storage'))
  );
  const app = express();

  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  // Every shop page shows the cart count in the header.
  app.use((req, res, next) => {
    req.cart = cart.priceCart(cart.readCart(req), catalog);
    res.locals.ctx = { cartCount: req.cart.count };
    next();
  });

  // ---------- Catalog ----------
  app.get('/', (req, res) => res.send(views.home(products.filter((p) => p.featured), res.locals.ctx)));

  app.get(['/shop', '/shop/:category'], (req, res, next) => {
    const category = req.params.category;
    if (category && !config.categories[category]) return next();
    let list = products.filter((p) => !category || p.category === category);
    const types = [...new Set(list.map((p) => p.type))];
    const type = types.includes(req.query.type) ? req.query.type : '';
    if (type) list = list.filter((p) => p.type === type);
    const sort = ['price-asc', 'price-desc'].includes(req.query.sort) ? req.query.sort : '';
    if (sort) list = [...list].sort((a, b) => (sort === 'price-asc' ? a.price - b.price : b.price - a.price));
    res.send(views.shop({ products: list, category, types, type, sort }, res.locals.ctx));
  });

  app.get('/product/:id', (req, res, next) => {
    const p = catalog.get(req.params.id);
    if (!p) return next();
    res.send(views.product(p, {}, res.locals.ctx));
  });

  // ---------- Cart ----------
  app.get('/cart', (req, res) => res.send(views.cartPage(req.cart, res.locals.ctx)));

  app.post('/cart/add', (req, res, next) => {
    const p = catalog.get(String(req.body.productId || ''));
    if (!p) return next();
    const size = String(req.body.size || '');
    if (!p.sizes.includes(size)) {
      return res.status(400).send(views.product(p, { error: 'Please choose a size.' }, res.locals.ctx));
    }
    const qty = Math.max(1, Math.min(cart.MAX_QTY, Math.floor(Number(req.body.qty)) || 1));
    cart.writeCart(res, cart.addLine(toLines(req.cart), p.id, size, qty));
    res.redirect(303, '/cart');
  });

  app.post('/cart/update', (req, res) => {
    const lines = toLines(req.cart);
    const i = Number(req.body.line);
    const qty = Math.floor(Number(req.body.qty));
    if (Number.isInteger(i) && lines[i] && Number.isFinite(qty)) {
      if (qty <= 0) lines.splice(i, 1);
      else lines[i][2] = Math.min(cart.MAX_QTY, qty);
    }
    cart.writeCart(res, lines);
    res.redirect(303, '/cart');
  });

  // ---------- Checkout and orders ----------
  app.get('/checkout', (req, res) => {
    if (!req.cart.items.length) return res.redirect('/cart');
    res.send(views.checkout(req.cart, { methods: shippingMethods }, res.locals.ctx));
  });

  app.post('/checkout', wrap(async (req, res) => {
    if (!req.cart.items.length) return res.redirect(303, '/cart');
    const keys = ['name', 'email', 'phone', 'shipping', 'address', 'city', 'notes'];
    const v = Object.fromEntries(keys.map((k) => [k, String(req.body[k] || '').trim().slice(0, k === 'notes' ? 1000 : 200)]));
    const errors = [];
    if (!v.name) errors.push('Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) errors.push('Please enter a valid email.');
    if (!v.phone) errors.push('Please enter a phone number.');
    const method = shippingMethods.find((m) => m.id === v.shipping);
    if (!method) errors.push('Please choose a delivery option.');
    else if (method.id !== config.pickupId && (!v.address || !v.city)) errors.push('Please enter your delivery address and area.');
    const c = cart.priceCart(cart.readCart(req), catalog, method);
    if (errors.length) return res.status(400).send(views.checkout(c, { errors, values: v, methods: shippingMethods }, res.locals.ctx));

    const { notes, shipping, ...customer } = v;
    if (method.id === config.pickupId) Object.assign(customer, { address: '', city: '' });
    const order = await orders.create({
      customer,
      notes,
      items: c.items.map((i) => ({ productId: i.product.id, name: i.product.name, size: i.size, qty: i.qty, price: i.product.price, lineTotal: i.lineTotal })),
      subtotal: c.subtotal,
      shipping: c.shipping,
      shippingMethod: { id: method.id, name: method.name, price: method.price },
      total: c.total,
      currency: config.currency,
    });
    cart.clearCart(res);
    res.redirect(303, `/order/${encodeURIComponent(order.id)}?token=${order.token}`);
  }));

  // Customer's private link to their order.
  app.get('/order/:id', wrap(async (req, res, next) => {
    const o = await orders.get(req.params.id);
    if (!o || !safeEqual(String(req.query.token || ''), o.token)) return next();
    res.send(views.orderConfirmation(o, { cartCount: req.cart.count }));
  }));

  // ---------- Admin ----------
  const admin = express.Router();
  admin.use(requireAdmin(adminPassword));
  admin.get('/', (req, res) => res.redirect('/admin/orders'));
  admin.get('/orders', wrap(async (req, res) => {
    const filter = STATUSES[req.query.status] ? req.query.status : 'all';
    const list = await orders.all();
    res.send(views.adminOrders(list.filter((o) => filter === 'all' || o.status === filter), filter));
  }));
  admin.get('/orders/:id', wrap(async (req, res, next) => {
    const o = await orders.get(req.params.id);
    if (!o) return next();
    res.send(views.adminOrder(o, { saved: req.query.saved === '1' }));
  }));
  admin.post('/orders/:id/status', wrap(async (req, res, next) => {
    const o = await orders.setStatus(req.params.id, String(req.body.status || ''));
    if (!o) return next();
    res.redirect(303, `/admin/orders/${encodeURIComponent(o.id)}?saved=1`);
  }));
  app.use('/admin', admin);

  app.use((req, res) => res.status(404).send(views.notFound(res.locals.ctx)));
  return app;
}

// Express 4 does not catch errors from async handlers; pass them on.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const toLines = (priced) => priced.items.map((i) => [i.product.id, i.size, i.qty]);

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// HTTP basic auth: any username, password from ADMIN_PASSWORD.
function requireAdmin(password) {
  return (req, res, next) => {
    if (!password) return res.status(503).send('Set ADMIN_PASSWORD to use the admin pages.');
    const [scheme, encoded] = (req.headers.authorization || '').split(' ');
    const given = scheme === 'Basic' && encoded ? Buffer.from(encoded, 'base64').toString().split(':').slice(1).join(':') : '';
    if (safeEqual(given, password)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Roseluxe admin"').status(401).send('Login required.');
  };
}

const app = createApp();

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Roseluxe running at http://localhost:${port}`));
}

// Vercel runs the exported app; tests build their own with createApp.
module.exports = app;
module.exports.createApp = createApp;
