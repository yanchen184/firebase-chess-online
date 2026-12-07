const test = require('node:test');
const assert = require('node:assert/strict');

const { firestoreTicketLedger, COLLECTION } = require('./ticketLedger');

function fakeDb(failWith) {
  const writes = [];
  return {
    writes,
    collection(name) {
      return {
        doc(id) {
          return {
            async create(data) {
              if (failWith) throw failWith;
              writes.push({ name, id, data });
            },
          };
        },
      };
    },
  };
}

test('第一次消耗：寫入 lobbyTickets/{jti}，到期時間取票證 exp', async () => {
  const db = fakeDb();
  assert.equal(await firestoreTicketLedger(db).consume('abc', 1700000000), true);
  assert.equal(db.writes[0].name, COLLECTION);
  assert.equal(db.writes[0].id, 'abc');
  assert.equal(db.writes[0].data.expiresAt.toMillis(), 1700000000 * 1000);
});

test('文件已存在（ALREADY_EXISTS）：回傳 false', async () => {
  const db = fakeDb(Object.assign(new Error('exists'), { code: 6 }));
  assert.equal(await firestoreTicketLedger(db).consume('abc', 1700000000), false);
});

test('其他錯誤：往外丟', async () => {
  const db = fakeDb(Object.assign(new Error('unavailable'), { code: 14 }));
  await assert.rejects(firestoreTicketLedger(db).consume('abc', 1700000000), /unavailable/);
});
