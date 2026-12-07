import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { onSnapshot, doc, addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import GameChat from '../components/GameChat';
import SpectatorsList from '../components/SpectatorsList';
import {
  isValidGuess,
  generateHint
} from '../utils/1a2b';
import { inviteeLabel, isInvitedPlayer, joinGame, make1A2BGuess } from '../services/GameService';
import '../styles/Game1A2B.css';

const summaryFor = (game, myRole, winnerName) => {
  if (game.winner === 'draw') return '雙方都沒在 10 次內猜出答案，和局';
  if (game.winner === myRole) return '恭喜！你猜出了正確的數字！';
  if (myRole) return `${winnerName} 先猜出答案，你輸了`;
  return `${winnerName} 猜出了答案`;
};

const Game1A2B = () => {
  const { gameId } = useParams();
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  const [game, setGame] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [guess, setGuess] = useState('');
  const [guessError, setGuessError] = useState('');
  const [actionError, setActionError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showChat, setShowChat] = useState(false);

  // Subscribe to game updates
  useEffect(() => {
    if (!gameId) return;

    const unsubscribe = onSnapshot(
      doc(db, 'games', gameId),
      (doc) => {
        if (doc.exists()) {
          const gameData = { id: doc.id, ...doc.data() };

          // Check if game is the correct type
          if (gameData.gameType !== '1a2b') {
            setError('這不是一個1A2B遊戲');
            setLoading(false);
            return;
          }

          setGame(gameData);
          setLoading(false);
        } else {
          setError('找不到遊戲');
          setLoading(false);
        }
      },
      (err) => {
        console.error('Error getting game:', err);
        setError('無法載入遊戲');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [gameId]);

  const handleJoin = async () => {
    if (!game || !currentUser) return;
    try {
      setActionError(null);
      await joinGame(gameId, {
        uid: currentUser.uid,
        displayName: currentUser.displayName || currentUser.email || '玩家',
        email: currentUser.email,
        emailVerified: currentUser.emailVerified
      });
    } catch (err) {
      console.error('Error joining game:', err);
      setActionError('無法加入對局：' + err.message);
    }
  };

  // Handle guess submission
  const handleSubmitGuess = async (e) => {
    e.preventDefault();

    if (!currentUser || !game || submitting) return;

    // Validate guess
    if (!isValidGuess(guess)) {
      setGuessError('請輸入4位不同的數字');
      return;
    }

    setGuessError('');
    setSubmitting(true);

    try {
      const result = await make1A2BGuess(gameId, guess);

      // Add system message to chat
      await addSystemMessage('guess', {
        player: currentUser.displayName,
        guess,
        result: `${result.a}A${result.b}B`
      });

      // Check for win
      if (result.isWin) {
        await addSystemMessage('game-result', {
          result: `${currentUser.displayName} 獲勝`,
          reason: '猜出正確數字'
        });
      } else if (result.isGameOver) {
        // Game over but not win
        await addSystemMessage('game-result', {
          result: '遊戲結束',
          reason: '剩餘猜測次數用完'
        });
      }

      // Clear guess input
      setGuess('');
    } catch (err) {
      console.error('Error making guess:', err);
      setGuessError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Add system message to chat
  const addSystemMessage = async (type, data) => {
    try {
      await addDoc(collection(db, 'games', gameId, 'messages'), {
        isSystem: true,
        type,
        ...data,
        timestamp: serverTimestamp()
      });
    } catch (err) {
      console.error('Error adding system message:', err);
    }
  };

  // Handle guess input change
  const handleGuessChange = (e) => {
    const input = e.target.value;

    // Only allow numeric input
    if (/^\d*$/.test(input) && input.length <= 4) {
      setGuess(input);
      setGuessError('');
    }
  };

  // Toggle chat visibility on mobile
  const toggleChat = () => {
    setShowChat(!showChat);
  };

  // Go back to games list
  const handleBack = () => {
    navigate('/games');
  };

  // Loading state
  if (loading) {
    return <div className="loading">載入中...</div>;
  }

  // Error state
  if (error) {
    return <div className="error">{error}</div>;
  }

  // No game found
  if (!game) {
    return <div className="error">找不到遊戲</div>;
  }

  // Both players guess the same system-generated number; player2 guesses first.
  const isPlayer1 = Boolean(currentUser) && game.player1.uid === currentUser.uid;
  const isPlayer2 = Boolean(currentUser) && game.player2?.uid === currentUser.uid;
  const myRole = isPlayer1 ? 'player1' : isPlayer2 ? 'player2' : null;
  const isInvited = Boolean(currentUser && !isPlayer1 && isInvitedPlayer(game, currentUser));
  const isMyTurn = game.status === 'active' && myRole === game.currentTurn;

  // Get player names for display
  const player1Name = game.player1.displayName || '玩家1';
  const player2Name = game.player2?.displayName || '玩家2';
  const currentTurnName = game.currentTurn === 'player1' ? player1Name : player2Name;
  const winnerName = game.winner === 'player1' ? player1Name : player2Name;
  const hint = generateHint(game.guesses);

  return (
    <div className="game-page game-1a2b">
      <div className="game-header">
        <button className="back-button" onClick={handleBack}>
          ← 返回
        </button>
        <h2>1A2B - {player1Name} vs {player2Name}</h2>
        {game.status === 'completed' && (
          <div className="game-result">
            {game.winner === 'draw' ? (
              <span>和局 - {game.winReason}</span>
            ) : (
              <span>
                {winnerName} 獲勝 - {game.winReason}
              </span>
            )}
          </div>
        )}
        <button
          className={`toggle-chat-button ${showChat ? 'active' : ''}`}
          onClick={toggleChat}
        >
          聊天
        </button>
      </div>

      <div className="game-container">
        <div className="main-content">
          <div className="left-column">
            <SpectatorsList gameId={gameId} game={game} />

            <div className="game-board-1a2b">
              <div className="game-status">
                {game.status === 'waiting' ? (
                  <div className="waiting-status">
                    {isInvited ? (
                      <button className="join-button" onClick={handleJoin}>加入對局</button>
                    ) : isPlayer1 ? (
                      <span>等待 {inviteeLabel(game)} 加入，可把本頁網址傳給對方</span>
                    ) : (
                      <span>等待受邀玩家加入</span>
                    )}
                  </div>
                ) : game.status === 'completed' ? (
                  <div className="completed-status">遊戲結束</div>
                ) : (
                  <div className="active-status">
                    <div className="current-turn">
                      {currentTurnName} 的回合
                      {isMyTurn && <span className="your-turn"> (你的回合)</span>}
                    </div>
                    <div className="remaining-guesses">
                      剩餘猜測次數: <span>{game.remainingGuesses}</span>
                    </div>
                  </div>
                )}
                {actionError && (
                  <div className="action-error" role="alert">{actionError}</div>
                )}
              </div>

              <div className="game-area">
                <div className="guess-history">
                  <h3>猜測歷史</h3>
                  <div className="guesses-list">
                    {game.guesses && game.guesses.length > 0 ? (
                      <table className="guesses-table">
                        <thead>
                          <tr>
                            <th>玩家</th>
                            <th>猜測</th>
                            <th>結果</th>
                          </tr>
                        </thead>
                        <tbody>
                          {game.guesses.map((guessItem, index) => (
                            <tr key={index} className={index % 2 === 0 ? 'even' : 'odd'}>
                              <td>{guessItem.playerName}</td>
                              <td>{guessItem.guess}</td>
                              <td className="result">{guessItem.a}A{guessItem.b}B</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="no-guesses">還沒有猜測記錄</div>
                    )}
                  </div>
                </div>

                <div className="game-controls">
                  {game.status === 'active' && myRole && (
                    <div className="guess-input-container">
                      <form onSubmit={handleSubmitGuess}>
                        <div className="guess-input-group">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={guess}
                            onChange={handleGuessChange}
                            placeholder="輸入4位不同的數字"
                            aria-label="猜測數字"
                            disabled={!isMyTurn || submitting}
                            className="guess-input"
                            maxLength={4}
                          />
                          <button
                            type="submit"
                            disabled={!isMyTurn || submitting || guess.length !== 4}
                            className="guess-button"
                          >
                            提交
                          </button>
                        </div>
                        {guessError && <div className="guess-error">{guessError}</div>}
                      </form>
                      {!isMyTurn && (
                        <div className="turn-message">等待 {currentTurnName} 猜測</div>
                      )}
                    </div>
                  )}

                  {game.status !== 'completed' && (
                    <div className="hint-box">
                      <div className="hint-title">提示:</div>
                      <div className="hint-content">{hint}</div>
                    </div>
                  )}

                  {game.status === 'completed' && (
                    <div className="game-completed">
                      {game.secretNumber && (
                        <div className="secret-number">
                          答案: <span>{game.secretNumber}</span>
                        </div>
                      )}
                      <div className="game-summary">{summaryFor(game, myRole, winnerName)}</div>
                    </div>
                  )}
                </div>
              </div>

              <div className="game-rules">
                <h3>遊戲規則</h3>
                <div className="rules-content">
                  <p>
                    <strong>1A2B</strong> 是一個猜數字遊戲。系統出一個4位不同數字的答案，雙方輪流猜同一個答案，受邀玩家先猜，先猜中的一方獲勝；雙方合計 10 次都沒猜中則和局。
                  </p>
                  <ul>
                    <li><strong>A</strong> 表示數字正確且位置也正確</li>
                    <li><strong>B</strong> 表示數字正確但位置錯誤</li>
                  </ul>
                  <p>例如: 答案是 1234，猜 1567 得到 1A0B (第一位正確)</p>
                </div>
              </div>
            </div>
          </div>

          <div className={`right-column ${showChat ? 'show' : ''}`}>
            <GameChat gameId={gameId} game={game} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Game1A2B;
