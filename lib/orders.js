// Tiny JSON-file store for orders.
// Good enough for a small shop; swap for a real database when traffic grows.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const STATUSES = { new: 'New', paid: 'Paid', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };

class OrderStore {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.file = path.join(dataDir, 'orders.json');
    if (!fs.existsSync(this.file)) fs.writeFileSync(this.file, '[]');
  }

  all() {
    return JSON.parse(fs.readFileSync(this.file, 'utf8'));
  }

  save(list) {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
    fs.renameSync(tmp, this.file);
  }

  get(id) {
    return this.all().find((o) => o.id === id) || null;
  }

  create(fields) {
    const list = this.all();
    const order = {
      id: nextNumber(list),
      token: crypto.randomBytes(16).toString('hex'),
      status: 'new',
      createdAt: new Date().toISOString(),
      ...fields,
    };
    list.unshift(order);
    this.save(list);
    return order;
  }

  setStatus(id, status) {
    if (!STATUSES[status]) return null;
    const list = this.all();
    const order = list.find((o) => o.id === id);
    if (!order) return null;
    order.status = status;
    this.save(list);
    return order;
  }
}

// Order numbers look like RL-1001, RL-1002, ...
function nextNumber(list) {
  const max = list.reduce((m, o) => Math.max(m, Number(o.id.slice(3)) || 0), 1000);
  return `RL-${max + 1}`;
}

module.exports = { OrderStore, STATUSES };
