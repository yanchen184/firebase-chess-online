// 測試不連真的遊戲王大廳；大廳狀態由 testSupport/fakeLobby 控制。
jest.mock('./lobby', () => require('./testSupport/fakeLobby'));
