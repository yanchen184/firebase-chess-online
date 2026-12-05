import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

const productionConfig = {
  apiKey: "AIzaSyARLxyx3ZdO9R0FOekKhsh_y9J2Zc3-Iqc",
  authDomain: "choicelight-99618.firebaseapp.com",
  databaseURL: "https://choicelight-99618-default-rtdb.firebaseio.com",
  projectId: "choicelight-99618",
  storageBucket: "choicelight-99618.appspot.com",
  messagingSenderId: "978242494736",
  appId: "1:978242494736:web:71fde3873636b993358595",
  measurementId: "G-WGWZ8LMS9P",
};

// demo- 開頭的 projectId 沒有對應的雲端專案，只能連 emulator。
const emulatorConfig = {
  apiKey: 'demo-key',
  authDomain: 'demo-chess-online.firebaseapp.com',
  projectId: 'demo-chess-online',
};

const useEmulator = process.env.REACT_APP_FIREBASE_EMULATOR === 'true';

const app = initializeApp(useEmulator ? emulatorConfig : productionConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app);

if (useEmulator) {
  const host = process.env.REACT_APP_FIREBASE_EMULATOR_HOST || '127.0.0.1';
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
  connectFunctionsEmulator(functions, host, 5001);
}

export default app;
