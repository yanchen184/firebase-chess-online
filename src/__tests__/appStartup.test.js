import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import { AuthProvider } from '../contexts/AuthContext';
import { GameProvider } from '../contexts/GameContext';
import { ALICE, BOB, ErrorBoundary, prepareBrowser, settle } from '../testSupport/clients';
import { signInAs } from '../testSupport/fakeAuth';
import { readCollection, resetFirestore } from '../testSupport/fakeFirestore';

jest.mock('firebase/firestore', () => require('../testSupport/fakeFirestore'));
jest.mock('firebase/auth', () => require('../testSupport/fakeAuth'));
jest.mock('../services/firebase', () => ({ auth: {}, db: {} }));

const openApp = (user, path) => {
  signInAs(user);
  window.history.pushState({}, '', path);
  return render(
    <AuthProvider>
      <GameProvider>
        <App />
      </GameProvider>
    </AuthProvider>
  );
};

const submitNewGame = async (placeholder, button) => {
  await settle();
  fireEvent.change(await screen.findByPlaceholderText(placeholder), { target: { value: BOB.email } });
  fireEvent.click(screen.getByRole('button', { name: button }));
  await waitFor(() => expect(readCollection('games')).toHaveLength(1));
};

beforeEach(() => {
  resetFirestore();
  prepareBrowser();
});

afterEach(() => window.history.pushState({}, '', '/'));

test('APP-01 排除外層 HashRouter 後，未登入會轉到登入頁', async () => {
  openApp(null, '/');
  await waitFor(() => expect(window.location.pathname).toBe('/login'));
});

test('APP-G1 缺口：依 index.js 的組法啟動時，巢狀 Router 讓整個網站無法顯示', async () => {
  signInAs(null);
  let entry;
  jest.spyOn(require('react-dom/client'), 'createRoot').mockReturnValueOnce({
    render: (element) => {
      entry = element;
    },
  });
  require('../index');
  render(<ErrorBoundary>{entry}</ErrorBoundary>);
  expect(await screen.findByTestId('crash')).toHaveTextContent('You cannot render a <Router> inside another <Router>');
});

test('APP-G2 缺口：從儀表板建局後，點進該局是找不到頁面', async () => {
  openApp(ALICE, '/games');
  await submitNewGame("Opponent's email", 'Create Game');
  fireEvent.click(await screen.findByText('View Game'));
  expect(window.location.pathname).toMatch(/^\/game\//);
  expect(await screen.findByText(/404/)).toBeInTheDocument();
});

test('APP-G3 缺口：從選擇遊戲頁建局後，受邀者打開該局也沒有加入的按鈕', async () => {
  const { unmount } = openApp(ALICE, '/games/new');
  await submitNewGame(/./, '創建遊戲');
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/chess\//));
  const path = window.location.pathname;
  await settle();
  unmount();
  const guest = openApp(BOB, path);
  expect(await screen.findByText('遊戲結束')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /加入|join/i })).toBeNull();
  expect(readCollection('games')[0].status).toBe('waiting');
  expect(guest.unmount).toThrow('cleanup is not a function');
});

test('APP-G4 缺口：網址在 GitHub Pages 子路徑時，首頁被當成找不到頁面', async () => {
  openApp(null, '/firebase-chess-online/');
  expect(await screen.findByText(/404/)).toBeInTheDocument();
});

test('APP-G5 缺口：個人資料頁按更新後，成功與失敗訊息都沒有', async () => {
  openApp(ALICE, '/profile');
  fireEvent.change(await screen.findByLabelText('Display Name'), { target: { value: '新名字' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Profile' }));
  await settle();
  expect(screen.getByRole('button', { name: 'Update Profile' })).toBeEnabled();
  expect(screen.queryByRole('alert')).toBeNull();
});
