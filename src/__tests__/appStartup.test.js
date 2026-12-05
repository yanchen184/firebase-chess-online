import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import { AuthProvider } from '../contexts/AuthContext';
import { createGame } from '../services/GameService';
import { ALICE, BOB, CAROL, prepareBrowser, settle } from '../testSupport/clients';
import {
  failNextProfileUpdate, readProfileUpdates, registerAccounts, resetProfileUpdates, signInAs,
} from '../testSupport/fakeAuth';
import { readCollection, readDocument, resetFirestore } from '../testSupport/fakeFirestore';

jest.mock('firebase/firestore', () => require('../testSupport/fakeFirestore'));
jest.mock('firebase/auth', () => require('../testSupport/fakeAuth'));
jest.mock('firebase/functions', () => require('../testSupport/fakeFunctions'));
jest.mock('../services/firebase', () => ({ auth: {}, db: {}, functions: {} }));

const openApp = (user, path) => {
  signInAs(user);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
};

/** 照瀏覽器載入的方式執行 index.js，讓它渲染到 #root。 */
let bootedRoot = null;

const bootEntry = () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);
  bootedRoot = root;
  jest.isolateModules(() => require('../index'));
};

beforeEach(() => {
  resetFirestore();
  prepareBrowser();
  registerAccounts([ALICE, BOB, CAROL]);
  resetProfileUpdates();
});

afterEach(() => {
  bootedRoot?.remove();
  bootedRoot = null;
  window.history.pushState({}, '', '/');
  window.location.hash = '';
});

test('APP-01 依 index.js 的組法啟動時，未登入會轉到登入頁', async () => {
  signInAs(null);
  bootEntry();
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  expect(window.location.hash).toBe('#/login');
});

test('APP-02 網址在 GitHub Pages 子路徑時，首頁照常顯示', async () => {
  signInAs(ALICE);
  window.history.pushState({}, '', '/firebase-chess-online/');
  bootEntry();
  expect(await screen.findByRole('heading', { name: '我的對局' })).toBeInTheDocument();
  expect(screen.queryByText(/404/)).toBeNull();
});

test('APP-03 從儀表板建局後進入該局，儀表板也列出這一局', async () => {
  const { unmount } = openApp(ALICE, '/games');
  fireEvent.click(await screen.findByRole('link', { name: '建立新對局' }));
  fireEvent.change(await screen.findByPlaceholderText(/./), { target: { value: BOB.email } });
  fireEvent.click(screen.getByRole('button', { name: '創建遊戲' }));
  await waitFor(() => expect(readCollection('games')).toHaveLength(1));
  expect(await screen.findByText(`等待 ${BOB.email} 加入，可把本頁網址傳給對方`)).toBeInTheDocument();
  unmount();

  openApp(ALICE, '/games');
  expect(await screen.findByTestId('game-card')).toHaveTextContent('等待加入');
});

test('APP-04 受邀者從邀請卡片進入後可加入，加入後對局開始', async () => {
  const id = await createGame(ALICE, BOB);
  openApp(BOB, '/games');
  fireEvent.click(await screen.findByRole('link', { name: '查看並加入' }));
  fireEvent.click(await screen.findByRole('button', { name: '加入對局' }));
  await waitFor(() => expect(readDocument(`games/${id}`)).toMatchObject({ status: 'active', blackPlayer: { uid: BOB.uid } }));
  await settle();
});

test('APP-05 未受邀的人打開等待中的對局，看不到加入按鈕', async () => {
  const id = await createGame(ALICE, BOB);
  openApp(CAROL, `/chess/${id}`);
  expect(await screen.findByText('等待受邀玩家加入')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '加入對局' })).toBeNull();
});

test('APP-06 未登入打開對局連結，登入後回到同一局', async () => {
  const id = await createGame(ALICE, BOB);
  openApp(null, `/games/${id}`);
  await screen.findByRole('heading', { name: 'Login' });
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: BOB.email } });
  fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'secret123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Login' }));
  expect(await screen.findByRole('button', { name: '加入對局' })).toBeInTheDocument();
});

test('APP-07 個人資料頁按更新後寫入顯示名稱並顯示成功訊息', async () => {
  openApp(ALICE, '/profile');
  fireEvent.change(await screen.findByLabelText('Display Name'), { target: { value: '新名字' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Profile' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Profile updated successfully!');
  expect(readProfileUpdates()).toEqual([{ uid: ALICE.uid, displayName: '新名字' }]);
  expect(screen.getByRole('button', { name: 'Update Profile' })).toBeEnabled();
});

test('APP-07 個人資料更新失敗時顯示錯誤訊息', async () => {
  failNextProfileUpdate(Object.assign(new Error('network'), { code: 'auth/network-request-failed' }));
  openApp(ALICE, '/profile');
  fireEvent.change(await screen.findByLabelText('Display Name'), { target: { value: '新名字' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Profile' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to update profile. Please try again.');
  expect(readProfileUpdates()).toEqual([]);
});
