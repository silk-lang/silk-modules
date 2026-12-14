process.removeAllListeners('warning');
const { DatabaseSync } = require('node:sqlite');
const a = new DatabaseSync(':memory:');
const b = new DatabaseSync(':memory:');
for (const db of [a, b]) db.exec('CREATE TABLE t(id INTEGER PRIMARY KEY, value TEXT)');
const session = a.createSession({ table: 't' });
const empty = session.changeset();
console.log(JSON.stringify([empty instanceof Uint8Array, empty.byteLength]));
a.exec("INSERT INTO t VALUES(1,'new'),(2,'second')");
const changes = session.changeset();
const patch = session.patchset();
console.log(
  JSON.stringify([
    changes instanceof Uint8Array,
    patch instanceof Uint8Array,
    changes.byteLength === changes.length,
    patch.byteLength === patch.length,
    changes.buffer !== patch.buffer
  ])
);
const bytes = new Uint8Array(changes.length + 8);
bytes.set(changes, 3);
const view = bytes.subarray(3, 3 + changes.length);
const ok = b.applyChangeset(view, {
  filter() {
    structuredClone(bytes.buffer, { transfer: [bytes.buffer] });
    return true;
  }
});
console.log(JSON.stringify([ok, view.length, b.prepare('SELECT * FROM t ORDER BY id').all()]));
session.close();
a.close();
b.close();
