import { resetServer } from './testSupport/fakeServer';
import { resetLobby } from './testSupport/fakeLobby';

jest.mock('./lobby', () => require('./testSupport/fakeLobby'));

beforeEach(() => {
  resetServer();
  resetLobby();
});
