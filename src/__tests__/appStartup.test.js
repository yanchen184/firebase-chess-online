import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import { AuthProvider } from '../contexts/AuthContext';
import { ALICE, BOB, CAROL, lobbyUserOf, prepareBrowser, settle } from '../testSupport/clients';
import { setLobbyState } from '../testSupport/fakeLobby';
import { readGame } from '../testSupport/fakeServer';
import { createInvite } from '../testSupport/matches';

/** user 為 null 表示大廳未登入。 */
const openApp = (user, path) => {
  setLobbyState({ user: user && lobbyUserOf(user) });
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
  prepareBrowser();
});

afterEach(() => {
  bootedRoot?.remove();
  bootedRoot = null;
  window.history.pushState({}, '', '/');
  window.location.hash = '';
});

test('APP-01 依 index.js 的組法啟動時，大廳未登入會轉到登入頁', async () => {
  bootEntry();
  expect(await screen.findByRole('heading', { name: '登入西洋棋對戰' })).toBeInTheDocument();
  expect(window.location.hash).toBe('#/login');
});

test('APP-02 網址帶子路徑時，大廳已登入直接顯示首頁', async () => {
  setLobbyState({ user: lobbyUserOf(ALICE) });
  window.history.pushState({}, '', '/sub/path/');
  bootEntry();
  expect(await screen.findByRole('heading', { name: '我的對局' })).toBeInTheDocument();
  expect(screen.queryByText(/404/)).toBeNull();
});

test('APP-03 從儀表板用玩家代碼建局後進入該局，儀表板也列出這一局', async () => {
  const { unmount } = openApp(ALICE, '/games');
  fireEvent.click(await screen.findByRole('link', { name: '建立新對局' }));
  fireEvent.change(await screen.findByLabelText('對手玩家代碼'), { target: { value: BOB.uid } });
  fireEvent.click(screen.getByRole('button', { name: '創建遊戲' }));
  expect(await screen.findByText(`等待 玩家代碼 ${BOB.uid} 加入，可把本頁網址傳給對方`)).toBeInTheDocument();
  unmount();

  openApp(ALICE, '/games');
  expect(await screen.findByTestId('game-card')).toHaveTextContent('等待加入');
});

test('APP-04 受邀者從邀請卡片進入後可加入，加入後對局開始', async () => {
  const { id } = await createInvite();
  openApp(BOB, '/games');
  fireEvent.click(await screen.findByRole('link', { name: '查看並加入' }));
  fireEvent.click(await screen.findByRole('button', { name: '加入對局' }));
  await waitFor(() => expect(readGame(id)).toMatchObject({ status: 'active', blackPlayer: { uid: BOB.uid } }));
  await settle();
});

test('APP-05 未受邀的人打開等待中的對局，看不到加入按鈕', async () => {
  const { id } = await createInvite();
  openApp(CAROL, `/chess/${id}`);
  expect(await screen.findByText('等待受邀玩家加入')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '加入對局' })).toBeNull();
});

test('APP-06 未登入打開對局連結，大廳登入後回到同一局', async () => {
  const { id } = await createInvite();
  openApp(null, `/games/${id}`);
  await screen.findByRole('heading', { name: '登入西洋棋對戰' });
  setLobbyState({ user: lobbyUserOf(BOB) });
  fireEvent.click(screen.getByRole('button', { name: '用遊戲王大廳帳號登入' }));
  expect(await screen.findByRole('button', { name: '加入對局' })).toBeInTheDocument();
});

test('APP-07 個人資料頁唯讀顯示大廳暱稱與玩家代碼', async () => {
  openApp(ALICE, '/profile');
  expect(await screen.findByText(ALICE.uid)).toBeInTheDocument();
  expect(screen.getByText('暱稱').nextSibling).toHaveTextContent(ALICE.displayName);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByRole('link', { name: '遊戲王大廳' })).toHaveAttribute('href', 'https://lobby.test');
});

test('APP-08 舊的註冊網址轉到大廳登入頁', async () => {
  openApp(null, '/register');
  expect(await screen.findByRole('heading', { name: '登入西洋棋對戰' })).toBeInTheDocument();
  expect(screen.queryByLabelText(/email/i)).toBeNull();
});
