// 只連本機 emulator（projectId demo-chess-online）：node e2e/rules_check.mjs
const PROJECT = 'demo-chess-online';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const FN = `http://127.0.0.1:5001/${PROJECT}/us-central1/guess1A2B`;

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const signUp = async (email) => {
  const res = await fetch(`${AUTH}/accounts:signUp?key=fake`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123', returnSecureToken: true }),
  });
  const body = await res.json();
  return { uid: body.localId, token: body.idToken, email };
};

const v = (x) => {
  if (x === null) return { nullValue: null };
  if (typeof x === 'string') return { stringValue: x };
  if (typeof x === 'number') return { integerValue: String(x) };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (Array.isArray(x)) return { arrayValue: x.length ? { values: x.map(v) } : {} };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, v(y)])) } };
};
const fields = (obj) => Object.fromEntries(Object.entries(obj).map(([k, y]) => [k, v(y)]));
const unv = (x) => {
  if ('stringValue' in x) return x.stringValue;
  if ('integerValue' in x) return Number(x.integerValue);
  if ('booleanValue' in x) return x.booleanValue;
  if ('nullValue' in x) return null;
  if ('arrayValue' in x) return (x.arrayValue.values || []).map(unv);
  if ('mapValue' in x) return Object.fromEntries(Object.entries(x.mapValue.fields || {}).map(([k, y]) => [k, unv(y)]));
  return x;
};

const fsReq = (method, path, token, body, query = '') =>
  fetch(`${FS}/${path}${query}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
const adminGet = async (path) => {
  const res = await fsReq('GET', path, 'owner');
  if (res.status === 404) return null;
  const doc = await res.json();
  return Object.fromEntries(Object.entries(doc.fields || {}).map(([k, y]) => [k, unv(y)]));
};
const mask = (obj) => `?${Object.keys(obj).map((k) => `updateMask.fieldPaths=${k}`).join('&')}`;
const patch = (path, token, obj) => fsReq('PATCH', path, token, { fields: fields(obj) }, mask(obj));
const docId = async (res) => (await res.json()).name.split('/').pop();

const callGuess = async (user, gameId, guess) => {
  const res = await fetch(FN, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(user ? { authorization: `Bearer ${user.token}` } : {}) },
    body: JSON.stringify({ data: { gameId, guess } }),
  });
  return { status: res.status, body: await res.json() };
};

const chessGame = (alice, bob, overrides = {}) => ({
  gameType: 'chess', status: 'active', currentTurn: 'white', board: 'start', moves: [], notation: [],
  boardPositions: [], drawOfferBy: null, lastMove: null, winner: null, winReason: null,
  invitedEmail: bob.email, white: '小白', black: '小黑',
  player1: { uid: alice.uid, displayName: '小白', email: alice.email },
  player2: { uid: bob.uid, displayName: '小黑', email: bob.email },
  whitePlayer: { uid: alice.uid, displayName: '小白' },
  blackPlayer: { uid: bob.uid, displayName: '小黑' },
  ...overrides,
});

const checkChess = async (alice, bob, carol) => {
  const forced = await fsReq('POST', 'games', alice.token, { fields: fields(chessGame(alice, bob)) });
  check('建立已指定對手且 active 的西洋棋對局被拒', forced.status === 403, `HTTP ${forced.status}`);

  const pending = { uid: null, displayName: bob.email, email: bob.email };
  const waiting = await fsReq('POST', 'games', alice.token,
    { fields: fields(chessGame(alice, bob, { status: 'waiting', player2: pending, blackPlayer: pending })) });
  check('建立等待中的西洋棋對局成功', waiting.status === 200, `HTTP ${waiting.status}`);
  const joined = { uid: bob.uid, displayName: '小黑', email: bob.email };
  const join = await patch(`games/${await docId(waiting)}`, bob.token,
    { status: 'active', player2: joined, blackPlayer: joined, black: '小黑' });
  check('受邀者加入西洋棋對局成功', join.status === 200, `HTTP ${join.status}`);

  const gameId = await docId(await fsReq('POST', 'games', 'owner', { fields: fields(chessGame(alice, bob)) }));
  const move = await patch(`games/${gameId}`, alice.token,
    { board: 'after-e4', currentTurn: 'black', moves: ['e4'], notation: ['e4'] });
  check('玩家寫入棋步成功', move.status === 200, `HTTP ${move.status}`);

  const swap = await patch(`games/${gameId}`, alice.token, { blackPlayer: { uid: alice.uid, displayName: '小白' } });
  check('玩家改對方身分被拒', swap.status === 403, `HTTP ${swap.status}`);

  const outsider = await patch(`games/${gameId}`, carol.token, { currentTurn: 'white' });
  check('第三人改西洋棋對局被拒', outsider.status === 403, `HTTP ${outsider.status}`);

  const resign = await patch(`games/${gameId}`, bob.token, { status: 'completed', winner: 'white', winReason: 'Resignation' });
  check('玩家投降成功', resign.status === 200, `HTTP ${resign.status}`);

  const rewrite = await patch(`games/${gameId}`, bob.token, { winner: 'black' });
  check('終局後改勝方被拒', rewrite.status === 403, `HTTP ${rewrite.status}`);

  const message = (user, obj) => fsReq('POST', `games/${gameId}/messages`, user.token, { fields: fields(obj) });
  const spoof = await message(carol, { text: '我認輸', uid: bob.uid, displayName: '小黑' });
  check('冒用他人 uid 發訊息被拒', spoof.status === 403, `HTTP ${spoof.status}`);
  const own = await message(carol, { text: '加油', uid: carol.uid, displayName: '觀眾' });
  check('觀眾以自己 uid 發訊息成功', own.status === 200, `HTTP ${own.status}`);
  const fakeSystem = await message(carol, { isSystem: true, type: 'resignation', player: '小黑' });
  check('非玩家寫系統訊息被拒', fakeSystem.status === 403, `HTTP ${fakeSystem.status}`);
  const system = await message(alice, { isSystem: true, type: 'move', player: '小白', move: 'e4' });
  check('玩家寫系統訊息成功', system.status === 200, `HTTP ${system.status}`);
};

const baseGame = (alice, bob) => ({
  gameType: '1a2b', status: 'waiting', currentTurn: 'player2', guesses: [], maxGuesses: 10, remainingGuesses: 10,
  player1: { uid: alice.uid, displayName: '小白', email: alice.email },
  player2: { uid: null, displayName: bob.email, email: bob.email },
  invitedEmail: bob.email,
});

const checkNumberGuess = async (alice, bob) => {
  const withSecret = await fsReq('POST', 'games', alice.token, { fields: fields({ ...baseGame(alice, bob), secretNumber: '1234' }) });
  check('建立帶 secretNumber 的 1A2B 對局被拒', withSecret.status === 403, `HTTP ${withSecret.status}`);

  const created = await fsReq('POST', 'games', alice.token, { fields: fields(baseGame(alice, bob)) });
  check('建立不帶答案的 1A2B 對局成功', created.status === 200, `HTTP ${created.status}`);
  const gameId = await docId(created);

  const join = await patch(`games/${gameId}`, bob.token,
    { status: 'active', player2: { uid: bob.uid, displayName: '小黑', email: bob.email } });
  check('受邀者加入 1A2B 對局成功', join.status === 200, `HTTP ${join.status}`);

  const unauth = await callGuess(null, gameId, '5678');
  check('未登入呼叫 guess1A2B 被拒', unauth.body.error?.status === 'UNAUTHENTICATED', JSON.stringify(unauth.body.error?.status));

  const offTurn = await callGuess(alice, gameId, '5678');
  check('非輪到的 player1 呼叫被拒', offTurn.body.error?.message === 'Not your turn', offTurn.body.error?.message);

  const bad = await callGuess(bob, gameId, '1123');
  check('格式錯誤的猜測被拒', bad.body.error?.status === 'INVALID_ARGUMENT', bad.body.error?.status);

  const first = await callGuess(bob, gameId, '5678');
  check('player2 透過 callable 猜測成功', first.status === 200 && typeof first.body.result?.a === 'number', JSON.stringify(first.body.result));

  const game = await adminGet(`games/${gameId}`);
  const secretDoc = await adminGet(`gameSecrets/${gameId}`);
  check('進行中對局文件沒有 secretNumber', game && !('secretNumber' in game) && game.currentTurn === 'player1' && game.guesses.length === 1);
  check('答案存在 gameSecrets', /^[1-9]\d{3}$/.test(secretDoc?.secretNumber || ''), secretDoc?.secretNumber);

  for (const [name, user] of [['alice', alice], ['bob', bob]]) {
    const read = await fsReq('GET', `gameSecrets/${gameId}`, user.token);
    check(`玩家 ${name} 讀 gameSecrets 被拒`, read.status === 403, `HTTP ${read.status}`);
  }
  const writeSecret = await fsReq('PATCH', `gameSecrets/${gameId}`, alice.token, { fields: fields({ secretNumber: '1234' }) });
  check('玩家寫 gameSecrets 被拒', writeSecret.status === 403, `HTTP ${writeSecret.status}`);
  const readTicket = await fsReq('GET', 'lobbyTickets/any-jti', alice.token);
  check('玩家讀 lobbyTickets 被拒', readTicket.status === 403, `HTTP ${readTicket.status}`);
  const writeTicket = await fsReq('PATCH', 'lobbyTickets/any-jti', alice.token, { fields: fields({ expiresAt: 1 }) });
  check('玩家寫 lobbyTickets 被拒', writeTicket.status === 403, `HTTP ${writeTicket.status}`);

  const tamper = await patch(`games/${gameId}`, alice.token, { status: 'completed', winner: 'player1' });
  check('玩家直接改 1A2B 對局文件被拒', tamper.status === 403, `HTTP ${tamper.status}`);

  const win = await callGuess(alice, gameId, secretDoc.secretNumber);
  check('player1 猜中答案獲勝', win.body.result?.isWin === true, JSON.stringify(win.body.result));
  const done = await adminGet(`games/${gameId}`);
  check('終局後對局文件寫回答案與勝方', done.status === 'completed' && done.winner === 'player1' && done.secretNumber === secretDoc.secretNumber);

  const after = await callGuess(bob, gameId, '5678');
  check('終局後再猜被拒', after.body.error?.message === 'Game not active', after.body.error?.message);
};

const main = async () => {
  const stamp = Date.now();
  const alice = await signUp(`alice${stamp}@example.test`);
  const bob = await signUp(`bob${stamp}@example.test`);
  const carol = await signUp(`carol${stamp}@example.test`);

  await checkChess(alice, bob, carol);
  await checkNumberGuess(alice, bob);

  const failed = results.filter(({ ok }) => !ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
};

main().catch((error) => { console.error(error); process.exit(1); });
