/** 測試用的記憶體 Firestore，只實作本專案用到的函式，不連任何網路。 */

const SERVER_TIMESTAMP = { __serverTimestamp: true };

let documents = new Map();
let listeners = new Set();
let clock = 0;
let nextId = 0;
let failure = null;

class FakeTimestamp {
  constructor(millis) {
    this.millis = millis;
  }
  toDate() {
    return new Date(this.millis);
  }
  toMillis() {
    return this.millis;
  }
}

export const Timestamp = {
  now: () => new FakeTimestamp((clock += 1000)),
  fromDate: (date) => new FakeTimestamp(date.getTime()),
};

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof FakeTimestamp);

const toStored = (value, path) => {
  if (value === undefined) throw new Error(`Unsupported field value: undefined (${path})`);
  if (value === SERVER_TIMESTAMP) return Timestamp.now();
  if (Array.isArray(value)) {
    if (value.some(Array.isArray)) throw new Error(`Nested arrays are not supported (${path})`);
    return value.map((item, index) => toStored(item, `${path}[${index}]`));
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toStored(item, `${path}.${key}`)]));
  }
  return value;
};

const readField = (data, field) => field.split('.').reduce((value, key) => value?.[key], data);

const writeField = (data, [key, ...rest], value) => ({
  ...data,
  [key]: rest.length === 0 ? value : writeField(data?.[key] ?? {}, rest, value),
});

const applyChange = (data, [field, value]) => {
  const path = field.split('.');
  if (value?.__arrayUnion) {
    const current = readField(data, field) ?? [];
    return writeField(data, path, [...current, ...toStored(value.__arrayUnion, field)]);
  }
  return writeField(data, path, toStored(value, field));
};

const documentSnapshot = (path) => ({
  id: path.split('/').pop(),
  exists: () => documents.has(path),
  data: () => documents.get(path),
});

const matches = (data, { field, operator, expected }) => {
  const actual = readField(data, field);
  if (operator === '==') return actual === expected;
  if (operator === 'in') return expected.includes(actual);
  throw new Error(`Unsupported operator ${operator}`);
};

const querySnapshot = ({ path, filters = [], orders = [] }) => {
  const depth = path.split('/').length + 1;
  const paths = [...documents.keys()]
    .filter((key) => key.startsWith(`${path}/`) && key.split('/').length === depth)
    .filter((key) => filters.every((filter) => matches(documents.get(key), filter)))
    .filter((key) => orders.every(({ field }) => readField(documents.get(key), field) !== undefined))
    .sort((left, right) =>
      orders.reduce((result, { field, direction }) => {
        if (result !== 0) return result;
        const difference =
          readField(documents.get(left), field).toMillis() - readField(documents.get(right), field).toMillis();
        return direction === 'desc' ? -difference : difference;
      }, 0)
    );
  const docs = paths.map(documentSnapshot);
  return { docs, empty: docs.length === 0, size: docs.length, forEach: (callback) => docs.forEach(callback) };
};

const snapshotOf = (target) => (target.kind === 'document' ? documentSnapshot(target.path) : querySnapshot(target));

const isAffected = (target, path) =>
  target.kind === 'document' ? target.path === path : path.startsWith(`${target.path}/`);

const commit = (path, data) => {
  documents = new Map(documents);
  if (data === null) documents.delete(path);
  else documents.set(path, data);
  [...listeners]
    .filter(({ target }) => isAffected(target, path))
    .forEach(({ target, next }) => next(snapshotOf(target)));
};

const checkFailure = (operation, path) => {
  if (failure?.(operation, path)) throw new Error('permission-denied');
};

export const serverTimestamp = () => SERVER_TIMESTAMP;
export const arrayUnion = (...items) => ({ __arrayUnion: items });
export const getFirestore = () => ({});
export const collection = (db, ...segments) => ({ kind: 'collection', path: segments.join('/') });
export const doc = (db, ...segments) => ({ kind: 'document', path: segments.join('/') });
export const where = (field, operator, expected) => ({ filter: { field, operator, expected } });
export const orderBy = (field, direction = 'asc') => ({ order: { field, direction } });

export const query = (source, ...constraints) => ({
  kind: 'collection',
  path: source.path,
  filters: constraints.flatMap(({ filter }) => filter ?? []),
  orders: constraints.flatMap(({ order }) => order ?? []),
});

export const getDoc = async ({ path }) => documentSnapshot(path);
export const getDocs = async (target) => querySnapshot(target);

export const setDoc = async ({ path }, data, { merge = false } = {}) => {
  checkFailure('set', path);
  const base = merge ? documents.get(path) ?? {} : {};
  commit(path, { ...base, ...toStored(data, path) });
};

export const addDoc = async ({ path }, data) => {
  const id = `doc${(nextId += 1)}`;
  checkFailure('add', path);
  commit(`${path}/${id}`, toStored(data, path));
  return { id, path: `${path}/${id}` };
};

export const updateDoc = async ({ path }, changes) => {
  checkFailure('update', path);
  if (!documents.has(path)) throw new Error('not-found');
  commit(path, Object.entries(changes).reduce(applyChange, documents.get(path)));
};

export const deleteDoc = async ({ path }) => commit(path, null);

/** 交易內的寫入在回呼成功後才套用；回呼丟錯時全部不寫。 */
export const runTransaction = async (db, run) => {
  const writes = [];
  const transaction = {
    get: async ({ path }) => documentSnapshot(path),
    update: (ref, changes) => {
      writes.push(() => updateDoc(ref, changes));
      return transaction;
    },
  };
  const result = await run(transaction);
  for (const write of writes) await write();
  return result;
};

export const onSnapshot = (target, next) => {
  const listener = { target, next };
  listeners.add(listener);
  Promise.resolve().then(() => listeners.has(listener) && next(snapshotOf(target)));
  return () => listeners.delete(listener);
};

export const resetFirestore = () => {
  documents = new Map();
  listeners = new Set();
  clock = 0;
  nextId = 0;
  failure = null;
};

export const readDocument = (path) => documents.get(path);
export const readCollection = (path) => querySnapshot({ path }).docs.map((item) => item.data());
export const seedDocument = (path, data) => commit(path, toStored(data, path));

/** 傳入 (operation, path) => boolean；回傳 true 的寫入會失敗。 */
export const failWritesWhen = (predicate) => {
  failure = predicate;
};
