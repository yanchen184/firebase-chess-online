/** 以指定使用者開啟頁面。同一時間只開一個瀏覽器畫面，對手的操作用 fakeServer 的 apiAs 直接打 API。 */
import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../contexts/AuthContext';
import PrivateRoute from '../components/PrivateRoute';
import { signOut } from '../api';
import { setLobbyState } from './fakeLobby';
import { registerLobbyAccounts } from './fakeServer';

export const ALICE = { uid: 'alice', displayName: '小白' };
export const BOB = { uid: 'bob', displayName: '小黑' };
export const CAROL = { uid: 'carol', displayName: '路人' };

registerLobbyAccounts([ALICE, BOB, CAROL]);

export const lobbyUserOf = (user) => ({ id: user.uid, name: user.displayName });

export class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? <p data-testid="crash">{this.state.error.message}</p> : this.props.children;
  }
}

/** jsdom 沒有 scrollIntoView，聊天室會呼叫它；程式內的除錯輸出一併關掉。 */
export const prepareBrowser = () => {
  Element.prototype.scrollIntoView = () => {};
  ['log', 'error', 'warn'].forEach((method) => jest.spyOn(console, method).mockImplementation(() => {}));
};

/** 等畫面更新完，包含伺服器推播與換手後清除選取的 effect。 */
export const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

let openedPage = null;

/** 換成另一個大廳帳號：先關掉上一個畫面並登出對局伺服器，跟同一台瀏覽器換人一樣。 */
export const switchUser = async (user) => {
  if (openedPage) {
    openedPage.unmount();
    openedPage = null;
  }
  await act(() => signOut());
  setLobbyState({ user: user && lobbyUserOf(user) });
};

/** 跟 App 一樣經過 PrivateRoute：登入還原完成後才掛上對局頁。 */
export const openGamePage = async (user, gameId, Page) => {
  await switchUser(user);
  const rendered = render(
    <ErrorBoundary>
      <MemoryRouter initialEntries={[`/play/${gameId}`]}>
        <AuthProvider>
          <Routes>
            <Route path="/play/:gameId" element={<PrivateRoute><Page /></PrivateRoute>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </ErrorBoundary>
  );
  openedPage = rendered;
  const { container } = rendered;
  await waitFor(() => expect(container.querySelector('.game-page, [data-testid="crash"]')).not.toBeNull());
  await settle();
  return {
    container,
    ui: within(container),
    unmount: () => {
      if (openedPage === rendered) openedPage = null;
      rendered.unmount();
    },
  };
};

/** 用畫面上的座標標籤找格子，黑方視角也適用。 */
export const squareOf = (container, position) => {
  const labels = (kind) => [...container.querySelectorAll(`.${kind}-label`)].map((label) => label.textContent);
  const index = labels('rank').indexOf(position[1]) * 8 + labels('file').indexOf(position[0]);
  return container.querySelectorAll('.chess-square')[index];
};

export const clickMove = ({ container }, from, to) => {
  fireEvent.click(squareOf(container, from));
  fireEvent.click(squareOf(container, to));
};
