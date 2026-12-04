/** 以指定使用者開啟頁面；同一個測試可開多個使用者，共用同一份假 Firestore。 */
import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../contexts/AuthContext';
import { signInAs } from './fakeAuth';

export const ALICE = { uid: 'alice', email: 'alice@example.test', displayName: '小白' };
export const BOB = { uid: 'bob', email: 'bob@example.test', displayName: '小黑' };
export const CAROL = { uid: 'carol', email: 'carol@example.test', displayName: '路人' };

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

/** 等畫面更新完，包含換手後清除選取的 effect。 */
export const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

export const openGamePage = async (user, gameId, Page) => {
  signInAs(user);
  const { container, unmount } = render(
    <ErrorBoundary>
      <MemoryRouter initialEntries={[`/play/${gameId}`]}>
        <AuthProvider>
          <Routes>
            <Route path="/play/:gameId" element={<Page />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </ErrorBoundary>
  );
  await waitFor(() => expect(container.querySelector('.game-page, [data-testid="crash"]')).not.toBeNull());
  await waitFor(() => expect(container.querySelector('.game-chat.loading')).toBeNull());
  return { container, unmount, ui: within(container) };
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
