const { test } = require('node:test');
const assert = require('node:assert');
const { OrderStore, Conflict } = require('../lib/orders');

// Behaves like Blob: a write only succeeds against the version that was read.
function fakeBackend({ conflicts = 0 } = {}) {
  const state = { list: [], version: 0, writes: 0 };
  return {
    state,
    async read() {
      return { list: structuredClone(state.list), etag: String(state.version) };
    },
    async write(list, etag) {
      state.writes++;
      if (conflicts-- > 0) {
        // Another instance saved an order in between.
        state.list.unshift({ id: 'RL-1001', token: 't', status: 'new' });
        state.version++;
        throw new Conflict();
      }
      assert.strictEqual(etag, String(state.version));
      state.list = list;
      state.version++;
    },
  };
}

test('create retries after a concurrent write and keeps both orders', async () => {
  const backend = fakeBackend({ conflicts: 1 });
  const store = new OrderStore(backend);
  const order = await store.create({ total: 10 });
  assert.strictEqual(order.id, 'RL-1002');
  assert.deepStrictEqual((await store.all()).map((o) => o.id), ['RL-1002', 'RL-1001']);
  assert.strictEqual(backend.state.writes, 2);
});

test('setStatus ignores unknown orders and statuses without writing', async () => {
  const backend = fakeBackend();
  const store = new OrderStore(backend);
  assert.strictEqual(await store.setStatus('RL-1001', 'shipped'), null);
  assert.strictEqual(await store.setStatus('RL-1001', 'bogus'), null);
  assert.strictEqual(backend.state.writes, 0);
});
