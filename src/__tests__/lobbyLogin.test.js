import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import { apiRequest, signInWithLobby, signOut } from '../api';
import { AuthProvider } from '../contexts/AuthContext';
import { prepareBrowser } from '../testSupport/clients';
import { readLobbyCalls, setLobbyState } from '../testSupport/fakeLobby';
import { registerLobbyAccounts } from '../testSupport/fakeServer';

const MING = { uid: 'u-ming', displayName: '王小明' };
const MING_LOBBY = { id: MING.uid, name: MING.displayName };

const openApp = (path = '/login') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );

const sessionCalls = () => global.fetch.mock.calls.filter(([path]) => path === '/api/session');

beforeAll(() => registerLobbyAccounts([MING]));

beforeEach(() => {
  prepareBrowser();
});

test('LOBBY-01 已登入大廳：開站即以大廳帳號登入，身分是大廳帳號 id 與暱稱', async () => {
  setLobbyState({ user: MING_LOBBY });
  openApp('/login');
  expect(await screen.findByRole('heading', { name: '我的對局' })).toBeInTheDocument();
  expect(screen.getByText('王小明')).toBeInTheDocument();
  expect(sessionCalls()).toHaveLength(1);
  expect(sessionCalls()[0][1].headers.authorization).toBe('Bearer ticket:u-ming:1');
});

test('LOBBY-02 未登入大廳：登入頁只有大廳登入按鈕，按下轉到大廳登入頁', async () => {
  openApp('/login');
  fireEvent.click(await screen.findByRole('button', { name: '用遊戲王大廳帳號登入' }));
  await waitFor(() => expect(readLobbyCalls().loginRedirects).toBe(1));
  expect(screen.queryByLabelText(/email|password/i)).toBeNull();
  expect(sessionCalls()).toHaveLength(0);
});

test('LOBBY-03 連不上大廳：顯示原因，不轉頁也不登入', async () => {
  setLobbyState({ unavailable: true });
  openApp('/login');
  expect(await screen.findByRole('alert')).toHaveTextContent('無法連到遊戲王大廳');
  fireEvent.click(screen.getByRole('button', { name: '用遊戲王大廳帳號登入' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('無法連到遊戲王大廳');
  expect(readLobbyCalls().loginRedirects).toBe(0);
});

test('LOBBY-04 伺服器拒絕票證：顯示伺服器給的原因並留在登入頁', async () => {
  setLobbyState({ user: MING_LOBBY, ticket: 'forged.ticket.value' });
  openApp('/login');
  expect(await screen.findByRole('alert')).toHaveTextContent('票證無效');
  fireEvent.click(screen.getByRole('button', { name: '用遊戲王大廳帳號登入' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('大廳帳號登入失敗：票證無效');
  expect(screen.queryByRole('heading', { name: '我的對局' })).toBeNull();
});

test('LOBBY-05 同一張票證不能換兩次 session', async () => {
  setLobbyState({ user: MING_LOBBY, ticket: 'ticket:u-ming:same' });
  openApp('/login');
  await screen.findByRole('heading', { name: '我的對局' });
  const replay = await global.fetch('/api/session', { method: 'POST', headers: { authorization: 'Bearer ticket:u-ming:same' } });
  expect(replay.status).toBe(401);
  expect((await replay.json()).error).toBe('票證已使用過');
});

test('LOBBY-06 登出時一併登出對局伺服器與大廳，回到登入頁', async () => {
  setLobbyState({ user: MING_LOBBY });
  openApp('/games');
  await screen.findByRole('heading', { name: '我的對局' });
  const token = window.localStorage.getItem('chess.sessionToken');
  fireEvent.click(screen.getAllByRole('button', { name: '登出' })[0]);
  expect(await screen.findByRole('button', { name: '用遊戲王大廳帳號登入' })).toBeInTheDocument();
  expect(readLobbyCalls().logouts).toBe(1);
  expect(window.localStorage.getItem('chess.sessionToken')).toBeNull();
  const me = await global.fetch('/api/me', { headers: { authorization: `Bearer ${token}` } });
  expect(me.status).toBe(401);
});

test('LOBBY-07 登出後，登出前已發出的換票與背景請求都不會再寫回 session', async () => {
  setLobbyState({ user: MING_LOBBY });
  const pending = signInWithLobby();
  await signOut();
  await expect(pending).rejects.toThrow('已登出');
  expect(window.localStorage.getItem('chess.sessionToken')).toBeNull();
  const before = sessionCalls().length;
  await expect(apiRequest('/api/games')).rejects.toThrow('已登出');
  expect(sessionCalls()).toHaveLength(before);
  expect(window.localStorage.getItem('chess.sessionToken')).toBeNull();
});
