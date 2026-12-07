/**
 * 大廳票證一次性消耗紀錄：Firestore lobbyTickets/{jti}。客戶端讀寫被 firestore.rules 擋下（沒有對應的 match）。
 */

const { Timestamp } = require('firebase-admin/firestore');

const COLLECTION = 'lobbyTickets';
const ALREADY_EXISTS = 6;

/** @param {import('firebase-admin/firestore').Firestore} db */
function firestoreTicketLedger(db) {
  return {
    async consume(jti, expiresAt) {
      try {
        await db.collection(COLLECTION).doc(jti).create({ expiresAt: Timestamp.fromMillis(expiresAt * 1000) });
        return true;
      } catch (error) {
        if (error.code === ALREADY_EXISTS) return false;
        throw error;
      }
    },
  };
}

module.exports = { firestoreTicketLedger, COLLECTION };
