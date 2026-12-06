import '@testing-library/jest-dom';
import { fireEvent, waitFor } from '@testing-library/react';
import Game from '../pages/Game';
import {
  createGame,
  getGamesForUser,
  isInvitedPlayer,
  joinGame,
  parseInvite,
  trustedEmailOf
} from '../services/GameService';
import { ALICE, BOB, openGamePage, prepareBrowser } from '../testSupport/clients';
import { readCollection, readDocument, resetFirestore } from '../testSupport/fakeFirestore';

jest.mock('firebase/firestore', () => require('../testSupport/fakeFirestore'));
jest.mock('firebase/auth', () => require('../testSupport/fakeAuth'));
jest.mock('firebase/functions', () => require('../testSupport/fakeFunctions'));
jest.mock('../services/firebase', () => ({ auth: {}, db: {}, functions: {} }));

/** 用 BOB 的 email 註冊大廳的冒名者；大廳不驗證 email。 */
const MALLORY = { uid: 'lobby-mallory', email: BOB.email, emailVerified: false, displayName: '冒名者' };
/** 只有大廳帳號、沒有 email 的玩家。 */
const MING = { uid: 'lobby-u-ming', email: null, displayName: '王小明' };

const gameOf = (id) => readDocument(`games/${id}`);

beforeEach(() => {
  resetFirestore();
  prepareBrowser();
});

describe('邀請比對只信任可信的身分', () => {
  test('LOBBY-09 大廳帳號帶著別人的 email：看不到邀請、加入被拒，本人仍可加入', async () => {
    const id = await createGame(ALICE, { email: BOB.email });

    await expect(joinGame(id, MALLORY)).rejects.toThrow('You were not invited to this game');
    expect(gameOf(id)).toMatchObject({ status: 'waiting', player2: { uid: null } });
    expect(await getGamesForUser(MALLORY)).toEqual([]);

    const page = await openGamePage(MALLORY, id, Game);
    expect(page.ui.queryByRole('button', { name: '加入對局' })).toBeNull();
    expect(page.ui.getByText('等待受邀玩家加入')).toBeInTheDocument();
    page.unmount();

    await joinGame(id, BOB);
    expect(gameOf(id)).toMatchObject({ status: 'active', player2: { uid: BOB.uid, email: BOB.email } });
  });

  test('LOBBY-10 用玩家代碼邀請大廳帳號：只有該代碼的人能加入', async () => {
    const id = await createGame(ALICE, { uid: MING.uid });
    expect(gameOf(id)).toMatchObject({ invitedUid: MING.uid, invitedEmail: null, player2: { uid: null, email: null } });

    await expect(joinGame(id, BOB)).rejects.toThrow('You were not invited to this game');
    await expect(joinGame(id, { ...MALLORY, uid: 'lobby-other' })).rejects.toThrow('You were not invited to this game');
    expect((await getGamesForUser(MING)).map((game) => game.id)).toEqual([id]);

    const page = await openGamePage(MING, id, Game);
    fireEvent.click(page.ui.getByRole('button', { name: '加入對局' }));
    await waitFor(() => expect(gameOf(id)).toMatchObject({ status: 'active', blackPlayer: { uid: MING.uid } }));
  });

  test('LOBBY-11 建局者看到受邀的玩家代碼；不能用玩家代碼邀請自己或填不合法的代碼', async () => {
    const id = await createGame(ALICE, { uid: MING.uid });
    const page = await openGamePage(ALICE, id, Game);
    expect(page.ui.getByText(`等待 玩家代碼 ${MING.uid} 加入，可把本頁網址傳給對方`)).toBeInTheDocument();
    page.unmount();

    await expect(createGame(ALICE, { uid: ALICE.uid })).rejects.toThrow('You cannot invite yourself');
    await expect(createGame(ALICE, { uid: 'a/b' })).rejects.toThrow('Invalid opponent');
    expect(readCollection('games')).toHaveLength(1);
  });

  test('LOBBY-12 已驗證 email 的大廳帳號與密碼帳號才算可信 email', () => {
    expect(trustedEmailOf(MALLORY)).toBe('');
    expect(trustedEmailOf({ ...MALLORY, emailVerified: true })).toBe(BOB.email);
    expect(trustedEmailOf({ ...BOB, email: 'Bob@Example.TEST' })).toBe(BOB.email);
    expect(trustedEmailOf(MING)).toBe('');
    expect(isInvitedPlayer({ invitedEmail: BOB.email, invitedUid: null }, MALLORY)).toBe(false);
    expect(isInvitedPlayer({ invitedEmail: BOB.email, invitedUid: null }, BOB)).toBe(true);
    expect(isInvitedPlayer({ invitedEmail: null, invitedUid: MING.uid }, MING)).toBe(true);
  });

  test('LOBBY-13 邀請欄位：含 @ 視為 email，否則視為玩家代碼', () => {
    expect(parseInvite(' Bob@Example.TEST ')).toEqual({ invitedEmail: BOB.email, invitedUid: null });
    expect(parseInvite('lobby-u-ming')).toEqual({ invitedEmail: null, invitedUid: 'lobby-u-ming' });
    expect(() => parseInvite('bob@')).toThrow('Invalid opponent email');
    expect(() => parseInvite('有 空 白')).toThrow('Invalid opponent');
    expect(() => parseInvite('')).toThrow('Invalid opponent');
  });
});
