import '@testing-library/jest-dom';
import { fireEvent, waitFor } from '@testing-library/react';
import Game from '../pages/Game';
import { isInvitedPlayer, parseInvite } from '../services/GameService';
import { ALICE, BOB, CAROL, openGamePage, prepareBrowser } from '../testSupport/clients';
import { apiAs, readGame } from '../testSupport/fakeServer';
import { createInvite } from '../testSupport/matches';

beforeEach(() => {
  prepareBrowser();
});

describe('邀請只認大廳玩家代碼', () => {
  test('LOBBY-09 非受邀者看不到邀請、加入被拒；受邀者從畫面加入', async () => {
    const { id } = await createInvite();
    const carol = await apiAs(CAROL);
    await expect(carol(`/api/games/${id}/join`, { method: 'POST' })).rejects.toThrow('你不是這局的受邀玩家');
    expect(readGame(id)).toMatchObject({ status: 'waiting' });
    expect((await carol('/api/games')).games).toEqual([]);

    const stranger = await openGamePage(CAROL, id, Game);
    expect(stranger.ui.queryByRole('button', { name: '加入對局' })).toBeNull();
    expect(stranger.ui.getByText('等待受邀玩家加入')).toBeInTheDocument();

    const bob = await apiAs(BOB);
    expect((await bob('/api/games')).games.map((game) => game.id)).toEqual([id]);
    const invitee = await openGamePage(BOB, id, Game);
    fireEvent.click(invitee.ui.getByRole('button', { name: '加入對局' }));
    await waitFor(() => expect(readGame(id)).toMatchObject({ status: 'active', blackPlayer: { uid: BOB.uid } }));
  });

  test('LOBBY-11 建局者看到受邀者的大廳名稱、畫面不出現玩家代碼；不能邀請自己或填不合法的代碼', async () => {
    await apiAs(BOB);
    const { id, alice } = await createInvite();
    const page = await openGamePage(ALICE, id, Game);
    expect(page.ui.getByText(`等待 ${BOB.displayName} 加入，可把本頁網址傳給對方`)).toBeInTheDocument();
    expect(page.ui.getByRole('heading', { name: `${ALICE.displayName} vs ${BOB.displayName}` })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(BOB.uid);
    page.unmount();

    await expect(alice('/api/games', { method: 'POST', body: { gameType: 'chess', opponent: ALICE.uid } })).rejects.toThrow('不能邀請自己');
    await expect(alice('/api/games', { method: 'POST', body: { gameType: 'chess', opponent: 'a/b' } })).rejects.toThrow('請輸入有效的對手玩家代碼');
    expect((await alice('/api/games')).games).toHaveLength(1);
  });

  test('LOBBY-12 受邀身分只比對玩家代碼', () => {
    expect(isInvitedPlayer({ invitedUid: BOB.uid }, BOB)).toBe(true);
    expect(isInvitedPlayer({ invitedUid: BOB.uid }, { ...CAROL, displayName: BOB.displayName })).toBe(false);
    expect(isInvitedPlayer({ invitedUid: BOB.uid }, null)).toBe(false);
  });

  test('LOBBY-13 邀請欄位只收玩家代碼', () => {
    expect(parseInvite(' u-ming ')).toBe('u-ming');
    expect(() => parseInvite('bob@example.test')).toThrow('請輸入有效的對手玩家代碼');
    expect(() => parseInvite('有 空 白')).toThrow('請輸入有效的對手玩家代碼');
    expect(() => parseInvite('')).toThrow('請輸入有效的對手玩家代碼');
  });
});
