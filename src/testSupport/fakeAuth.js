/** 測試用的 Firebase Auth，登入者由 signInAs 指定。 */

let user = null;
let accounts = new Map();
const listeners = new Set();

const notify = () => listeners.forEach((callback) => callback(user));

export const signInAs = (nextUser) => {
  user = nextUser;
};

export const readSignedInUser = () => user;

/** 讓這些使用者可以從登入表單用 email 登入。 */
export const registerAccounts = (users) => {
  accounts = new Map(users.map((account) => [account.email, account]));
};

export const getAuth = () => ({});
export const onAuthStateChanged = (auth, callback) => {
  let subscribed = true;
  listeners.add(callback);
  Promise.resolve().then(() => subscribed && callback(user));
  return () => {
    subscribed = false;
    listeners.delete(callback);
  };
};
export const createUserWithEmailAndPassword = async () => ({ user });
export const signInWithEmailAndPassword = async (auth, email) => {
  const account = accounts.get(email);
  if (!account) {
    throw Object.assign(new Error('auth/invalid-credential'), { code: 'auth/invalid-credential' });
  }
  user = account;
  notify();
  return { user };
};
/** fakeFunctions 的 lobbyLogin 發的 token 是「custom:<使用者 JSON>」。 */
export const signInWithCustomToken = async (auth, token) => {
  if (typeof token !== 'string' || !token.startsWith('custom:')) {
    throw Object.assign(new Error('auth/invalid-custom-token'), { code: 'auth/invalid-custom-token' });
  }
  user = JSON.parse(token.slice('custom:'.length));
  notify();
  return { user };
};
export const signOut = async () => {
  user = null;
  notify();
};
let profileUpdates = [];
let nextProfileFailure = null;

/** 下一次 updateProfile 拋出這個錯誤。 */
export const failNextProfileUpdate = (error) => {
  nextProfileFailure = error;
};
export const readProfileUpdates = () => profileUpdates;
export const resetProfileUpdates = () => {
  profileUpdates = [];
  nextProfileFailure = null;
};
export const updateProfile = async (target, changes) => {
  if (nextProfileFailure) {
    const error = nextProfileFailure;
    nextProfileFailure = null;
    throw error;
  }
  profileUpdates = [...profileUpdates, { uid: target?.uid, ...changes }];
};
