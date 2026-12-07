import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { openRealtime } from '../api';
import { listGames, isInvitedPlayer } from '../services/GameService';

const STATUS_LABELS = {
  waiting: '等待加入',
  active: '進行中',
  completed: '已結束',
};

const GAME_LABELS = {
  chess: '西洋棋',
  '1a2b': '1A2B',
};

/** 列出使用者建立、加入或受邀的對局。 */
const Dashboard = () => {
  const { currentUser } = useAuth();
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadGames = useCallback(async () => {
    try {
      setError('');
      setGames(await listGames());
    } catch (err) {
      setError(`無法載入對局列表：${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  // 有人邀請、加入或走棋時伺服器推 games-changed，重新讀一次列表
  useEffect(() => {
    loadGames();
    return openRealtime({
      onMessage: (message) => {
        if (message.type === 'games-changed') loadGames();
      },
    });
  }, [loadGames]);

  const invitations = games.filter(
    (game) => game.status === 'waiting' && game.player1?.uid !== currentUser.uid
  );
  const ongoing = games.filter((game) => !invitations.includes(game) && game.status !== 'completed');
  const completed = games.filter((game) => game.status === 'completed');

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <h1 className="text-3xl font-bold">我的對局</h1>
        <Link
          to="/games/new"
          className="inline-block text-center bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded"
        >
          建立新對局
        </Link>
      </div>

      <p className="text-sm text-gray-600 mb-4">
        我的玩家代碼：<code className="bg-gray-100 px-1 rounded select-all" data-testid="player-code">{currentUser.uid}</code>
        <span className="ml-2">（對方可用它邀請你）</span>
      </p>

      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-gray-600">載入對局中...</p>
      ) : (
        <>
          <GameSection title="收到的邀請" empty="目前沒有邀請。" games={invitations} currentUser={currentUser} />
          <GameSection title="進行中與等待中" empty="目前沒有進行中的對局。" games={ongoing} currentUser={currentUser} />
          <GameSection title="已結束" empty="還沒有結束的對局。" games={completed} currentUser={currentUser} />
        </>
      )}
    </div>
  );
};

const GameSection = ({ title, empty, games, currentUser }) => (
  <section className="mb-8">
    <h2 className="text-xl font-bold mb-4">{title}</h2>
    {games.length === 0 ? (
      <p className="text-gray-600">{empty}</p>
    ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {games.map((game) => (
          <GameCard key={game.id} game={game} currentUser={currentUser} />
        ))}
      </div>
    )}
  </section>
);

const GameCard = ({ game, currentUser }) => {
  const isCreator = game.player1?.uid === currentUser.uid;
  const opponent = isCreator ? game.player2 : game.player1;
  const isInvitation = game.status === 'waiting' && !isCreator && isInvitedPlayer(game, currentUser);
  const action = isInvitation ? '查看並加入' : game.status === 'active' ? '進入對局' : '查看對局';

  return (
    <div className="bg-white rounded-lg shadow-md p-5" data-testid="game-card">
      <div className="flex justify-between items-start gap-2 mb-3">
        <h3 className="text-lg font-semibold break-all">
          {GAME_LABELS[game.gameType] || '西洋棋'} vs {opponent?.displayName || '對手'}
        </h3>
        <span className="shrink-0 bg-blue-100 text-blue-800 text-xs font-medium px-2.5 py-0.5 rounded">
          {STATUS_LABELS[game.status] || game.status}
        </span>
      </div>
      <Link
        to={`/games/${game.id}`}
        className="inline-block bg-blue-500 hover:bg-blue-700 text-white text-sm font-bold py-2 px-4 rounded"
      >
        {action}
      </Link>
    </div>
  );
};

export default Dashboard;
