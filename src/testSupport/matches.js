/** 用 API 建好對局：ALICE 建局邀請 BOB，BOB 加入；changes 用來擺出特定局面。 */
import { ALICE, BOB } from './clients';
import { apiAs, readGame, seedGame } from './fakeServer';

export const createInvite = async (gameType = 'chess', opponent = BOB.uid) => {
  const alice = await apiAs(ALICE);
  const { game } = await alice('/api/games', { method: 'POST', body: { gameType, opponent } });
  return { id: game.id, alice };
};

export const startGame = async (changes = {}, gameType = 'chess') => {
  const { id, alice } = await createInvite(gameType);
  const bob = await apiAs(BOB);
  await bob(`/api/games/${id}/join`, { method: 'POST' });
  if (Object.keys(changes).length > 0) seedGame(id, changes);
  return { id, alice, bob, game: () => readGame(id) };
};
