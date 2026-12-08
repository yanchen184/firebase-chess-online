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
    <div className="max-w-[950px] mx-auto text-[#3b2a1e]">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 sm:mb-6">
        <h1 className="text-[28px] sm:text-[42px] leading-tight font-bold">我的對局</h1>
        <Link
          to="/games/new"
          className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[48px] px-8 rounded-lg bg-[#4a2f20] hover:bg-[#3b2a1e] text-white text-lg sm:text-[20px] font-bold"
        >
          建立新對局
        </Link>
      </div>

      <PlayerCodeCard code={currentUser.uid} />

      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-[#8a7a6a]">載入對局中...</p>
      ) : (
        <>
          <GameSection title="收到的邀請" empty="目前沒有邀請。" games={invitations} currentUser={currentUser} wide />
          <GameSection title="進行中與等待中" empty="目前沒有進行中的對局。" games={ongoing} currentUser={currentUser} />
          <GameSection title="已結束" empty="還沒有結束的對局。" games={completed} currentUser={currentUser} />
        </>
      )}
    </div>
  );
};

const CARD = 'bg-white rounded-xl border border-[#e6dccb] shadow-[0_2px_6px_rgba(59,42,30,0.08)]';
const PRIMARY_BUTTON = 'bg-[#4a2f20] hover:bg-[#3b2a1e] text-white';
const SECONDARY_BUTTON = 'bg-white border-2 border-[#4a2f20] text-[#4a2f20] hover:bg-[#f6f1e7]';
const BADGE_STYLES = {
  waiting: 'bg-[#fde8bd] text-[#8a5a14]',
  active: 'bg-[#d6f2d0] text-[#2f7d4a]',
  completed: 'bg-[#ece5d9] text-[#6b5b4b]',
};

const PlayerCodeCard = ({ code }) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className={`${CARD} px-4 py-4 sm:px-8 mb-4 sm:mb-7`} aria-label="我的玩家代碼">
      <h2 className="text-lg sm:text-[20px] font-bold">我的玩家代碼</h2>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 my-1">
        <code className="font-mono text-[15px] sm:text-[28px] font-semibold break-all select-all" data-testid="player-code">
          {code}
        </code>
        <button
          type="button"
          onClick={copy}
          className="min-h-[44px] sm:min-h-[40px] px-5 rounded-lg border-2 border-[#8b5a2b] text-[#8b5a2b] font-bold hover:bg-[#f6f1e7]"
        >
          {copied ? '已複製' : '複製'}
        </button>
      </div>
      <p className="text-[15px] sm:text-base text-[#8a7a6a]">對方可用它邀請你</p>
    </section>
  );
};

const GameSection = ({ title, empty, games, currentUser, wide = false }) => (
  <section className="mb-4 sm:mb-6">
    <h2 className="text-[22px] sm:text-[32px] leading-tight font-bold mb-3 sm:mb-5">{title}</h2>
    {games.length === 0 ? (
      <p className="text-[#8a7a6a]">{empty}</p>
    ) : (
      <div className={`grid grid-cols-1 gap-4 sm:gap-6 ${wide ? '' : 'md:grid-cols-2'}`}>
        {games.map((game) => (
          <GameCard key={game.id} game={game} currentUser={currentUser} wide={wide} />
        ))}
      </div>
    )}
  </section>
);

const GameCard = ({ game, currentUser, wide }) => {
  const isCreator = game.player1?.uid === currentUser.uid;
  const opponent = isCreator ? game.player2 : game.player1;
  const isInvitation = game.status === 'waiting' && !isCreator && isInvitedPlayer(game, currentUser);
  const action = isInvitation ? '查看並加入' : game.status === 'active' ? '進入對局' : '查看對局';
  const buttonStyle = game.status === 'completed' ? SECONDARY_BUTTON : PRIMARY_BUTTON;

  return (
    <div
      className={`${CARD} p-3 sm:px-8 ${wide ? 'sm:py-4' : 'sm:py-5'} flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-6`}
      data-testid="game-card"
    >
      <div className={`flex-1 min-w-0 flex gap-2 ${wide ? 'flex-col sm:flex-row sm:items-center sm:gap-8' : 'flex-col'}`}>
        <h3 className="flex items-center gap-3 min-w-0 text-[20px] sm:text-[22px] leading-tight sm:leading-normal font-bold">
          <span aria-hidden="true" className="shrink-0 text-[24px] leading-none">♞</span>
          <span className="truncate">
            {GAME_LABELS[game.gameType] || '西洋棋'} vs {opponent?.displayName || '對手'}
          </span>
        </h3>
        <span
          className={`self-start sm:self-auto shrink-0 rounded-full px-4 sm:px-5 py-0.5 sm:py-1 text-[14px] leading-5 sm:text-[17px] sm:leading-6 font-bold ${
            BADGE_STYLES[game.status] || BADGE_STYLES.completed
          } ${wide ? '' : 'sm:ml-9 sm:self-start'}`}
        >
          {STATUS_LABELS[game.status] || game.status}
        </span>
      </div>
      <Link
        to={`/games/${game.id}`}
        className={`shrink-0 inline-flex items-center justify-center min-h-[44px] rounded-lg text-lg font-bold px-7 ${
          wide ? 'sm:px-9' : ''
        } ${buttonStyle}`}
      >
        {action}
      </Link>
    </div>
  );
};

export default Dashboard;
