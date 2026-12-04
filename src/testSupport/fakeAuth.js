/** 測試用的 Firebase Auth，登入者由 signInAs 指定。 */

let user = null;

export const signInAs = (nextUser) => {
  user = nextUser;
};

export const getAuth = () => ({});
export const onAuthStateChanged = (auth, callback) => {
  let subscribed = true;
  Promise.resolve().then(() => subscribed && callback(user));
  return () => {
    subscribed = false;
  };
};
export const createUserWithEmailAndPassword = async () => ({ user });
export const signInWithEmailAndPassword = async () => ({ user });
export const signOut = async () => {};
export const updateProfile = async () => {};
