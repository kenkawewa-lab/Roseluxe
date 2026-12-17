// Order store: the whole order list is kept as one JSON document.
// Good enough for a small shop; swap for a real database when traffic grows.
//
// Where the document lives:
// - Vercel Blob (private store) when BLOB_READ_WRITE_TOKEN is set, which is how it runs on Vercel.
// - Otherwise a file, orders.json, in the data directory (local runs and servers with a disk).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const STATUSES = { new: 'New', paid: 'Paid', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };

class FileBackend {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'orders.json');
  }

  async read() {
    try {
      return { list: JSON.parse(await fs.promises.readFile(this.file, 'utf8')) };
    } catch (err) {
      if (err.code === 'ENOENT') return { list: [] };
      throw err;
    }
  }

  // One process owns the file, so no version check is needed.
  async write(list) {
    await fs.promises.mkdir(this.dataDir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(list, null, 2));
    await fs.promises.rename(tmp, this.file);
  }
}

class Conflict extends Error {}

class BlobBackend {
  constructor({ pathname = 'orders/orders.json', token } = {}) {
    this.blob = require('@vercel/blob');
    this.pathname = pathname;
    this.token = token;
  }

  async read() {
    const res = await this.blob.get(this.pathname, { access: 'private', useCache: false, token: this.token });
    if (!res || res.statusCode !== 200) return { list: [], etag: null };
    const text = await new Response(res.stream).text();
    return { list: JSON.parse(text), etag: res.blob.etag };
  }

  // Several function instances can write at once, so only overwrite the version we read.
  async write(list, etag) {
    try {
      await this.blob.put(this.pathname, JSON.stringify(list, null, 2), {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: Boolean(etag),
        cacheControlMaxAge: 60,
        token: this.token,
        ...(etag ? { ifMatch: etag } : {}),
      });
    } catch (err) {
      // A newer version exists (ifMatch failed) or another instance created the file first.
      if (err instanceof this.blob.BlobPreconditionFailedError || (!etag && /exist/i.test(err.message || ''))) throw new Conflict();
      throw err;
    }
  }
}

class OrderStore {
  constructor(backend) {
    this.backend = backend;
  }

  async all() {
    return (await this.backend.read()).list;
  }

  async get(id) {
    return (await this.all()).find((o) => o.id === id) || null;
  }

  // Read, change, write; retry if another instance wrote in between.
  async update(change) {
    for (let attempt = 0; ; attempt++) {
      const { list, etag } = await this.backend.read();
      const result = change(list);
      if (result === null) return null;
      try {
        await this.backend.write(list, etag);
        return result;
      } catch (err) {
        if (!(err instanceof Conflict) || attempt >= 4) throw err;
      }
    }
  }

  create(fields) {
    return this.update((list) => {
      const order = {
        id: nextNumber(list),
        token: crypto.randomBytes(16).toString('hex'),
        status: 'new',
        createdAt: new Date().toISOString(),
        ...fields,
      };
      list.unshift(order);
      return order;
    });
  }

  setStatus(id, status) {
    if (!STATUSES[status]) return Promise.resolve(null);
    return this.update((list) => {
      const order = list.find((o) => o.id === id);
      if (!order) return null;
      order.status = status;
      return order;
    });
  }
}

// Order numbers look like RL-1001, RL-1002, ...
function nextNumber(list) {
  const max = list.reduce((m, o) => Math.max(m, Number(o.id.slice(3)) || 0), 1000);
  return `RL-${max + 1}`;
}

// Pick where orders are kept from the environment.
function defaultBackend(dataDir) {
  if (process.env.BLOB_READ_WRITE_TOKEN) return new BlobBackend();
  if (process.env.VERCEL && !process.env.DATA_DIR) {
    console.warn('No BLOB_READ_WRITE_TOKEN: orders go to /tmp and will be lost. Connect a Blob store to the project.');
    return new FileBackend('/tmp/roseluxe');
  }
  return new FileBackend(dataDir);
}

module.exports = { OrderStore, FileBackend, BlobBackend, Conflict, defaultBackend, STATUSES };
