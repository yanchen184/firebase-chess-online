import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import { AuthProvider } from '../contexts/AuthContext';
import { ALICE, prepareBrowser } from '../testSupport/clients';
import { readSignedInUser, registerAccounts, signInAs } from '../testSupport/fakeAuth';
import { resetFirestore } from '../testSupport/fakeFirestore';
import { readAdminUsers, resetAdminUsers, setLobbyAccounts } from '../testSupport/fakeFunctions';
import { readLobbyCalls, resetLobby, setLobbyState } from '../testSupport/fakeLobby';

jest.mock('firebase/firestore', () => require('../testSupport/fakeFirestore'));
jest.mock('firebase/auth', () => require('../testSupport/fakeAuth'));
jest.mock('firebase/functions', () => require('../testSupport/fakeFunctions'));
jest.mock('../services/firebase', () => ({ auth: {}, db: {}, functions: {} }));

const MING = { id: 'u-ming', name: '王小明', email: 'ming@example.test' };

const openLogin = () => {
  signInAs(null);
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
};

beforeEach(() => {
  resetFirestore();
  prepareBrowser();
  registerAccounts([ALICE]);
  resetLobby();
  resetAdminUsers();
  setLobbyAccounts([MING]);
});

test('LOBBY-01 已登入大廳：一鍵以大廳帳號進入，建立 lobby-<id> 帳號並進到我的對局', async () => {
  setLobbyState({ user: { id: MING.id, name: MING.name } });
  openLogin();
  fireEvent.click(await screen.findByRole('button', { name: '以大廳帳號「王小明」進入' }));
  expect(await screen.findByRole('heading', { name: '我的對局' })).toBeInTheDocument();
  // 大廳不驗證 email，票證沒有 email_verified: true，Firebase 帳號不帶 email。
  expect(readSignedInUser()).toEqual({ uid: 'lobby-u-ming', displayName: '王小明', email: null });
  expect(readAdminUsers()).toEqual([{ uid: 'lobby-u-ming', displayName: '王小明' }]);
});

test('LOBBY-02 未登入大廳：按鈕轉到大廳登入頁', async () => {
  openLogin();
  fireEvent.click(await screen.findByRole('button', { name: '用遊戲王大廳帳號登入' }));
  await waitFor(() => expect(readLobbyCalls().loginRedirects).toBe(1));
  expect(readSignedInUser()).toBeNull();
});

test('LOBBY-03 連不上大廳：大廳按鈕停用，Email 登入照常可用', async () => {
  setLobbyState({ unavailable: true });
  openLogin();
  expect(await screen.findByText('目前連不上遊戲王大廳，請改用下方 Email 登入。')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '用遊戲王大廳帳號登入' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: ALICE.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Login' }));
  expect(await screen.findByRole('heading', { name: '我的對局' })).toBeInTheDocument();
});

test('LOBBY-04 錯票：顯示伺服器給的原因，不登入也不建帳號', async () => {
  setLobbyState({ user: { id: MING.id, name: MING.name }, ticket: 'forged.ticket.value' });
  openLogin();
  fireEvent.click(await screen.findByRole('button', { name: '以大廳帳號「王小明」進入' }));
  expect(await screen.findByText('大廳帳號登入失敗：票證簽章無效')).toBeInTheDocument();
  expect(readSignedInUser()).toBeNull();
  expect(readAdminUsers()).toEqual([]);
});

test('LOBBY-05 email 已被密碼帳號使用：大廳帳號仍可登入，但不帶 email', async () => {
  resetAdminUsers([{ uid: ALICE.uid, email: MING.email }]);
  setLobbyState({ user: { id: MING.id, name: MING.name } });
  openLogin();
  fireEvent.click(await screen.findByRole('button', { name: '以大廳帳號「王小明」進入' }));
  expect(await screen.findByRole('heading', { name: '我的對局' })).toBeInTheDocument();
  expect(readSignedInUser()).toEqual({ uid: 'lobby-u-ming', displayName: '王小明', email: null });
});

test('LOBBY-06 大廳帳號登出時一併登出大廳；密碼帳號登出不碰大廳', async () => {
  setLobbyState({ user: { id: MING.id, name: MING.name } });
  const { unmount } = openLogin();
  fireEvent.click(await screen.findByRole('button', { name: '以大廳帳號「王小明」進入' }));
  await screen.findByRole('heading', { name: '我的對局' });
  fireEvent.click(screen.getAllByRole('button', { name: 'Logout' })[0]);
  await waitFor(() => expect(readSignedInUser()).toBeNull());
  await waitFor(() => expect(readLobbyCalls().logouts).toBe(1));
  unmount();

  signInAs(ALICE);
  render(
    <MemoryRouter initialEntries={['/games']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
  await screen.findByRole('heading', { name: '我的對局' });
  fireEvent.click(screen.getAllByRole('button', { name: 'Logout' })[0]);
  await waitFor(() => expect(readSignedInUser()).toBeNull());
  expect(readLobbyCalls().logouts).toBe(1);
});
