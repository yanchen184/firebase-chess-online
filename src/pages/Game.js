import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useGameRoom } from '../hooks/useGameRoom';
import ChessBoard from '../components/ChessBoard';
import GameChat from '../components/GameChat';
import SpectatorsList from '../components/SpectatorsList';
import {
  joinGame,
  makeChessMove,
  resignGame,
  respondDraw,
  inviteeLabel,
  isInvitedPlayer
} from '../services/GameService';
import '../styles/Game.css';

const Game = () => {
  const { gameId } = useParams();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const { game, messages, spectators, loading, error, applyGame } = useGameRoom(gameId);

  const [actionError, setActionError] = useState(null);
  const [showChat, setShowChat] = useState(false);
  const chatRef = useRef(null);

  const runAction = async (action, failure) => {
    if (!game || !currentUser) return;
    try {
      setActionError(null);
      applyGame(await action());
    } catch (err) {
      setActionError(`${failure}：${err.message}`);
    }
  };

  const handleJoin = () => runAction(() => joinGame(gameId), '無法加入對局');

  // ChessBoard 算出的 newBoard 只用於畫面；伺服器依存檔局面重算棋盤與勝負。
  const handleMove = (from, to, piece, newBoard, moveInfo) =>
    runAction(() => makeChessMove(gameId, { from, to, promotionPiece: moveInfo?.promotionPiece }), '無法走這步');

  const handleResign = () => runAction(() => resignGame(gameId), '無法投降');

  // 對手已提和就接受，否則提出和棋
  const handleDrawOffer = () => {
    const opponentOffered = game?.drawOfferBy && game.drawOfferBy !== (game.whitePlayer.uid === currentUser?.uid ? 'white' : 'black');
    return runAction(() => respondDraw(gameId, opponentOffered ? 'accept' : 'offer'), '無法處理和棋要求');
  };

  const handleDeclineDraw = () => runAction(() => respondDraw(gameId, 'decline'), '無法拒絕和棋要求');

  // Toggle chat visibility on mobile
  const toggleChat = () => {
    setShowChat(!showChat);
  };

  // 手機版聊天區在棋盤下方，打開時捲到聊天區。
  useEffect(() => {
    if (showChat) chatRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [showChat]);
  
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
  
  // Determine current player status
  const isWhitePlayer = currentUser && game.whitePlayer.uid === currentUser.uid;
  const isBlackPlayer = currentUser && game.blackPlayer.uid === currentUser.uid;
  const isPlayer = isWhitePlayer || isBlackPlayer;
  const isCreator = currentUser && game.player1?.uid === currentUser.uid;
  const isInvited = Boolean(currentUser && !isCreator && isInvitedPlayer(game, currentUser));

  // Check if there's a draw offer and if it's to the current player
  const hasDrawOffer = game.drawOfferBy && (
    (isWhitePlayer && game.drawOfferBy === 'black') ||
    (isBlackPlayer && game.drawOfferBy === 'white')
  );
  
  // Determine if the current player offered a draw
  const offeredDraw = game.drawOfferBy && (
    (isWhitePlayer && game.drawOfferBy === 'white') ||
    (isBlackPlayer && game.drawOfferBy === 'black')
  );
  
  return (
    <div className="game-page">
      <div className="game-header">
        <button className="back-button" onClick={handleBack}>
          ← 返回
        </button>
        <h2>{game.white} vs {game.black}</h2>
        {game.status === 'completed' && (
          <div className="game-result">
            {game.winner === 'draw' ? (
              <span>和棋 - {game.winReason}</span>
            ) : (
              <span>{game.winner === 'white' ? game.white : game.black} 獲勝 - {game.winReason}</span>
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
        <div className="game-info">
          <div className="player-info white-player">
            <div className="player-name">
              {game.white}
              {isWhitePlayer && <span className="you-indicator">(你)</span>}
            </div>
            <div className="player-pieces">
              ♙♘♗♖♕♔
            </div>
          </div>
          
          <div className="game-status">
            {game.status === 'active' ? (
              <div className="current-turn">
                {game.currentTurn === 'white' ? game.white : game.black} 的回合
                {((isWhitePlayer && game.currentTurn === 'white') || 
                  (isBlackPlayer && game.currentTurn === 'black')) && 
                  <span className="your-turn"> (你的回合)</span>}
              </div>
            ) : game.status === 'waiting' ? (
              <div className="waiting-status">
                {isInvited ? (
                  <button className="join-button" onClick={handleJoin}>加入對局</button>
                ) : isCreator ? (
                  <span>等待 {inviteeLabel(game)} 加入，可把本頁網址傳給對方</span>
                ) : (
                  <span>等待受邀玩家加入</span>
                )}
              </div>
            ) : (
              <div className="game-over">遊戲結束</div>
            )}
            {actionError && (
              <div className="action-error" role="alert">{actionError}</div>
            )}
            
            {game.status === 'active' && isPlayer && (
              <div className="game-actions">
                <button 
                  className="resign-button" 
                  onClick={handleResign}
                >
                  投降
                </button>
                
                {hasDrawOffer ? (
                  <div className="draw-offer-actions">
                    <div className="draw-offer-message">
                      對手提出和棋要求
                    </div>
                    <button className="accept-draw-button" onClick={handleDrawOffer}>
                      接受
                    </button>
                    <button className="decline-draw-button" onClick={handleDeclineDraw}>
                      拒絕
                    </button>
                  </div>
                ) : (
                  <button 
                    className="offer-draw-button" 
                    onClick={handleDrawOffer}
                    disabled={offeredDraw}
                  >
                    {offeredDraw ? '已提出和棋' : '提出和棋'}
                  </button>
                )}
              </div>
            )}
          </div>
          
          <div className="player-info black-player">
            <div className="player-name">
              {game.black}
              {isBlackPlayer && <span className="you-indicator">(你)</span>}
              {game.status === 'waiting' && isInvited && (
                <span className="you-indicator">(你，受邀尚未加入)</span>
              )}
            </div>
            <div className="player-pieces">
              ♟♞♝♜♛♚
            </div>
          </div>
        </div>
        
        <div className="main-content">
          <div className="left-column">
            <SpectatorsList spectators={spectators} />
          
            <div className="board-with-notation">
              <ChessBoard 
                board={game.board} 
                currentTurn={game.currentTurn}
                onMove={handleMove}
                userId={currentUser?.uid}
                game={game}
                lastMove={game.lastMove}
                moveHistory={game.moves || []}
              />
              
              <div className="move-history">
                <h3>着法記錄</h3>
                <div className="notation-list">
                  {(game.notation || []).map((notation, index) => (
                    <div key={index} className="notation-item">
                      {index % 2 === 0 && <span className="move-number">{Math.floor(index / 2) + 1}.</span>}
                      <span className="move-notation">{notation}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          
          <div ref={chatRef} className={`right-column ${showChat ? 'show' : ''}`}>
            <GameChat gameId={gameId} game={game} messages={messages} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Game;