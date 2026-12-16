// Tiny JSON-file store for customer requests.
// Good enough for a small shop; swap for a real database when traffic grows.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class RequestStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'requests.json');
    this.uploadDir = path.join(dataDir, 'uploads');
    fs.mkdirSync(this.uploadDir, { recursive: true });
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
    return this.all().find((r) => r.id === id) || null;
  }

  create(fields) {
    const list = this.all();
    const request = {
      id: nextReference(list),
      token: crypto.randomBytes(16).toString('hex'),
      status: 'new',
      createdAt: new Date().toISOString(),
      ...fields,
      response: null,
    };
    list.unshift(request);
    this.save(list);
    return request;
  }

  update(id, changes) {
    const list = this.all();
    const i = list.findIndex((r) => r.id === id);
    if (i === -1) return null;
    list[i] = { ...list[i], ...changes };
    this.save(list);
    return list[i];
  }
}

// References look like RQ-0001, RQ-0002, ...
function nextReference(list) {
  const max = list.reduce((m, r) => Math.max(m, Number(r.id.slice(3)) || 0), 0);
  return `RQ-${String(max + 1).padStart(4, '0')}`;
}

module.exports = { RequestStore };
