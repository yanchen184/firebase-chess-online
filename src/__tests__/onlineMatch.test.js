import '@testing-library/jest-dom';
import { fireEvent, waitFor, within } from '@testing-library/react';
import Game from '../pages/Game';
import { boardOf, pieceAt } from '../testSupport/chessPositions';
import { ALICE, BOB, CAROL, clickMove, openGamePage, prepareBrowser, settle, squareOf } from '../testSupport/clients';
import { apiAs, openSocketCount, readGame, readMessages } from '../testSupport/fakeServer';
import { createInvite, startGame } from '../testSupport/matches';

/** 在畫面上走一步，等伺服器存好、推播回到畫面。 */
const play = async (id, client, from, to) => {
  const count = readGame(id).moves.length;
  clickMove(client, from, to);
  await waitFor(() => expect(readGame(id).moves).toHaveLength(count + 1));
  await settle();
};

/** 對手不開畫面，直接打 API 走棋。 */
const remoteMove = async (api, id, from, to, promotionPiece) => {
  await api(`/api/games/${id}/move`, { method: 'POST', body: { from, to, promotionPiece } });
  await settle();
};

const systemMessages = (id) => readMessages(id).filter(({ isSystem }) => isSystem);

beforeEach(() => {
  prepareBrowser();
});

describe('對局流程', () => {
  test('MATCH-01 建局後等待對手，受邀者加入後開始且白方先走，第三人不能加入', async () => {
    const { id } = await createInvite();
    expect(readGame(id)).toMatchObject({ status: 'waiting', currentTurn: 'white' });
    const bob = await apiAs(BOB);
    await bob(`/api/games/${id}/join`, { method: 'POST' });
    expect(readGame(id)).toMatchObject({ status: 'active', blackPlayer: { uid: BOB.uid } });
    const carol = await apiAs(CAROL);
    await expect(carol(`/api/games/${id}/join`, { method: 'POST' })).rejects.toThrow();
  });

  test('MATCH-02 走棋即時推給對手，沒輪到的一方在畫面上不能走', async () => {
    const { id, bob } = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    clickMove(white, 'e7', 'e5');
    expect(white.container.querySelectorAll('.valid-move')).toHaveLength(0);
    await play(id, white, 'e2', 'e4');
    expect(white.container.querySelector('.your-turn')).toBeNull();
    await remoteMove(bob, id, 'e7', 'e5');
    await waitFor(() => expect(squareOf(white.container, 'e5')).toHaveTextContent('♟'));
    expect(white.container.querySelector('.your-turn')).not.toBeNull();

    const black = await openGamePage(BOB, id, Game);
    expect(squareOf(black.container, 'e4')).toHaveTextContent('♙');
    expect(black.container.querySelector('.your-turn')).toBeNull();
  });

  test('MATCH-03 走到將死後，雙方都看到勝方與原因', async () => {
    const { id, bob } = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    await play(id, white, 'f2', 'f3');
    await remoteMove(bob, id, 'e7', 'e5');
    await play(id, white, 'g2', 'g4');
    await remoteMove(bob, id, 'd8', 'h4');
    expect(readGame(id)).toMatchObject({ status: 'completed', winner: 'black', winReason: 'Checkmate' });
    await waitFor(() => expect(white.container.querySelector('.result-reason')).toHaveTextContent(/^將死・黑方勝$/));
    expect(white.ui.getByRole('heading', { name: '你輸了' })).toBeInTheDocument();
    const black = await openGamePage(BOB, id, Game);
    expect(black.container.querySelector('.result-reason')).toHaveTextContent(/^將死・黑方勝$/);
    expect(black.ui.getByRole('heading', { name: '你贏了' })).toBeInTheDocument();
    expect(black.container.querySelector('.game-result')).toBeNull();
  });

  test('MATCH-04 兵走到底線時選馬，棋盤上就變成馬', async () => {
    const { id } = await startGame({ board: boardOf({ e1: 'K', h7: 'k', a7: 'P', b2: 'P' }), boardPositions: [] });
    const white = await openGamePage(ALICE, id, Game);
    clickMove(white, 'a7', 'a8');
    fireEvent.click(white.container.querySelectorAll('.promotion-option')[3]);
    await waitFor(() => expect(readGame(id).moves).toHaveLength(1));
    expect(pieceAt(readGame(id).board, 'a8')).toMatchObject({ type: 'knight', color: 'white' });
  });

  test('MATCH-05 提出和棋後對手可拒絕，也可接受', async () => {
    const { id, bob } = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    fireEvent.click(white.ui.getByText('提出和棋'));
    await white.ui.findByText('已提出和棋');
    await bob(`/api/games/${id}/draw`, { method: 'POST', body: { action: 'decline' } });
    fireEvent.click(await white.ui.findByText('提出和棋'));
    await white.ui.findByText('已提出和棋');

    const black = await openGamePage(BOB, id, Game);
    fireEvent.click(await black.ui.findByText('接受'));
    await waitFor(() => expect(readGame(id)).toMatchObject({ status: 'completed', winner: 'draw', winReason: 'Agreement' }));
    await waitFor(() => expect(black.container.querySelector('.result-reason')).toHaveTextContent(/^協議和棋$/));
    expect(black.ui.getByRole('heading', { name: '和棋' })).toBeInTheDocument();
  });

  test('MATCH-06 投降後由對手獲勝', async () => {
    const { id } = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    fireEvent.click(white.ui.getByText('投降'));
    await waitFor(() => expect(readGame(id)).toMatchObject({ status: 'completed', winner: 'black', winReason: 'Resignation' }));
  });

  test('MATCH-07 聊天訊息即時推給對手並標示發話方', async () => {
    const { id, bob } = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    await bob(`/api/games/${id}/messages`, { method: 'POST', body: { text: '請多指教' } });
    expect(await white.ui.findByText('請多指教')).toBeInTheDocument();
    expect(white.container.querySelector('.username')).toHaveTextContent('小黑 (黑方)');
    fireEvent.change(white.ui.getByPlaceholderText('輸入訊息...'), { target: { value: '彼此彼此' } });
    fireEvent.click(white.ui.getByText('發送'));
    expect(await white.ui.findByText('彼此彼此')).toBeInTheDocument();
    expect(readMessages(id).map(({ text }) => text)).toEqual(['請多指教', '彼此彼此']);
  });

  test('MATCH-08 非玩家開啟對局時列為觀眾，且不能走棋；離開後連線關閉', async () => {
    const { id } = await startGame();
    const guest = await openGamePage(CAROL, id, Game);
    expect(await guest.ui.findByText('觀眾 (1)')).toBeInTheDocument();
    clickMove(guest, 'e2', 'e4');
    expect(guest.container.querySelectorAll('.valid-move')).toHaveLength(0);
    expect(guest.ui.queryByText('投降')).toBeNull();
    guest.unmount();
    await settle();
    expect(openSocketCount()).toBe(0);
  });
});

describe('對局回歸', () => {
  test('MATCH-09 有人走棋後，觀戰者即時看到新局面', async () => {
    const { id, alice } = await startGame();
    const guest = await openGamePage(CAROL, id, Game);
    await guest.ui.findByText('觀眾 (1)');
    await remoteMove(alice, id, 'e2', 'e4');
    await waitFor(() => expect(squareOf(guest.container, 'e4')).toHaveTextContent('♙'));
    expect(guest.ui.queryByTestId('crash')).toBeNull();
  });

  test('MATCH-10 著法紀錄由伺服器寫入並顯示，將死記成 #', async () => {
    const { id, bob } = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    await play(id, white, 'f2', 'f3');
    await remoteMove(bob, id, 'e7', 'e5');
    await play(id, white, 'g2', 'g4');
    await remoteMove(bob, id, 'd8', 'h4');
    expect(readGame(id).notation).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    await waitFor(() => expect(white.container.textContent).toContain('Qh4#'));
    expect(systemMessages(id).filter(({ type }) => type === 'move').map(({ move }) => move)).toContain('Qh4#');
  });

  test('MATCH-11 送出棋步時連不上伺服器，顯示錯誤、棋盤仍在、對局沒變', async () => {
    const { id } = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    global.fetch.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')));
    clickMove(white, 'e2', 'e4');
    expect(await white.ui.findByRole('alert')).toHaveTextContent('無法走這步');
    expect(white.container.querySelector('.chess-square')).not.toBeNull();
    expect(readGame(id).moves).toHaveLength(0);
    expect(systemMessages(id).filter(({ type }) => type === 'move')).toHaveLength(0);
  });

  test('MATCH-12 提和後有人走棋，提議清除，提議者仍可投降', async () => {
    const { id, bob } = await startGame();
    const white = await openGamePage(ALICE, id, Game);
    fireEvent.click(white.ui.getByText('提出和棋'));
    await white.ui.findByText('已提出和棋');
    expect(white.ui.getByText('投降')).toBeEnabled();
    await play(id, white, 'e2', 'e4');
    expect(readGame(id).drawOfferBy).toBeNull();
    await remoteMove(bob, id, 'e7', 'e5');
    expect(white.ui.getByText('投降')).toBeEnabled();
    expect(white.ui.getByText('提出和棋')).toBeInTheDocument();
  });

  test('MATCH-17 投降的聊天室系統訊息寫出投降方', async () => {
    const { id, alice } = await startGame();
    const black = await openGamePage(BOB, id, Game);
    await alice(`/api/games/${id}/resign`, { method: 'POST' });
    await waitFor(() => expect(black.container.querySelectorAll('.system-message')).toHaveLength(2));
    const messages = black.container.querySelectorAll('.system-message');
    expect([...messages].map(({ textContent }) => textContent.trim())).toEqual([
      '小白 投降了',
      '遊戲結束: 小黑 獲勝 - 投降',
    ]);
  });
});

describe('終局與再來一局', () => {
  test('MATCH-26 終局按再來一局：交換執子立刻開始，對手頁出現新局入口，雙方都按也只有一局', async () => {
    const { id, alice } = await startGame();
    const black = await openGamePage(BOB, id, Game);
    await alice(`/api/games/${id}/resign`, { method: 'POST' });
    fireEvent.click(await black.ui.findByRole('button', { name: '再來一局（交換執子）' }));
    await waitFor(() => expect(readGame(id).rematchId).toBeTruthy());
    const next = readGame(readGame(id).rematchId);
    expect(next).toMatchObject({ status: 'active', rematchOf: id, currentTurn: 'white' });
    expect(next.whitePlayer.uid).toBe(BOB.uid);
    expect(next.blackPlayer.uid).toBe(ALICE.uid);
    black.unmount();

    const white = await openGamePage(ALICE, id, Game);
    expect(white.ui.getByRole('button', { name: '前往再戰對局' })).toBeInTheDocument();
    const again = await alice(`/api/games/${id}/rematch`, { method: 'POST' });
    expect(again.game.id).toBe(next.id);
    expect(systemMessages(id).map(({ type }) => type)).toEqual(['resignation', 'game-result', 'rematch']);
  });

  test('MATCH-27 觀眾看到勝方名字而不是你贏了，且沒有再來一局按鈕', async () => {
    const { id, alice } = await startGame();
    await alice(`/api/games/${id}/resign`, { method: 'POST' });
    const viewer = await openGamePage(CAROL, id, Game);
    expect(viewer.ui.getByRole('heading', { name: '小黑 獲勝' })).toBeInTheDocument();
    expect(viewer.ui.queryByRole('button', { name: '再來一局（交換執子）' })).toBeNull();
    expect(within(viewer.ui.getByRole('region', { name: '對局結果' })).getByRole('button', { name: '回對局列表' })).toBeInTheDocument();
  });
});

describe('受邀者與升變', () => {
  test('MATCH-20 受邀者加入前開啟對局頁，不列為觀眾並看到受邀身分', async () => {
    const { id } = await createInvite();
    const invitee = await openGamePage(BOB, id, Game);
    expect(invitee.ui.getByText('觀眾 (0)')).toBeInTheDocument();
    expect(invitee.container.querySelector('.black-player')).toHaveTextContent('(你，受邀尚未加入)');
    const stranger = await openGamePage(CAROL, id, Game);
    expect(await stranger.ui.findByText('觀眾 (1)')).toBeInTheDocument();
    expect(stranger.container.querySelector('.black-player')).not.toHaveTextContent('受邀尚未加入');
  });

  test('MATCH-25 黑方從畫面升變為后並將軍，白方看到新棋子與輪到自己', async () => {
    const { id } = await startGame({ board: boardOf({ a1: 'K', h8: 'k', b2: 'p', h2: 'P' }), boardPositions: [], currentTurn: 'black' });
    const black = await openGamePage(BOB, id, Game);
    clickMove(black, 'b2', 'b1');
    expect(black.ui.getByText('選擇升變棋子')).toBeInTheDocument();
    expect(black.container.querySelectorAll('.promotion-option')).toHaveLength(4);
    fireEvent.click(black.container.querySelectorAll('.promotion-option')[0]);
    await waitFor(() => expect(readGame(id).moves).toHaveLength(1));
    await settle();
    expect(pieceAt(readGame(id).board, 'b1')).toMatchObject({ type: 'queen', color: 'black' });
    expect(readGame(id).notation).toEqual(['b1=Q+']);
    expect(black.ui.queryByText('選擇升變棋子')).toBeNull();

    const white = await openGamePage(ALICE, id, Game);
    expect(squareOf(white.container, 'b1')).toHaveTextContent('♛');
    expect(white.container.querySelector('.your-turn')).not.toBeNull();
  });
});
