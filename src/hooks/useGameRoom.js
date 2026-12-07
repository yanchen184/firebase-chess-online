import { useCallback, useEffect, useState } from 'react';
import { openRealtime } from '../api';
import { getGame } from '../services/GameService';

/**
 * 一局的即時狀態：先用 REST 讀一次，之後由 WebSocket 推送對局、聊天與觀眾名單。
 * applyGame 讓操作的回應立即更新畫面，不必等推送。
 * @param {string} gameId
 */
export function useGameRoom(gameId) {
  const [game, setGame] = useState(null);
  const [messages, setMessages] = useState([]);
  const [spectators, setSpectators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!gameId) return undefined;
    let active = true;
    setLoading(true);
    setError(null);

    getGame(gameId)
      .then((snapshot) => {
        if (!active) return;
        setGame(snapshot.game);
        setMessages(snapshot.messages);
      })
      .catch((err) => {
        if (active) setError(err.status === 404 ? '找不到遊戲' : `無法載入遊戲：${err.message}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const close = openRealtime({
      gameId,
      onMessage: (message) => {
        if (!active) return;
        if (message.type === 'game' && message.game?.id === gameId) {
          setGame(message.game);
          setMessages(message.messages);
        } else if (message.type === 'spectators' && message.gameId === gameId) {
          setSpectators(message.spectators);
        }
      },
    });

    return () => {
      active = false;
      close();
    };
  }, [gameId]);

  const applyGame = useCallback((next) => {
    if (next) setGame((current) => (!current || next.updatedAt >= current.updatedAt ? next : current));
  }, []);

  return { game, messages, spectators, loading, error, applyGame };
}
