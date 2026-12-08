import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';
import { sendChatMessage } from '../services/GameService';
import { outcomeReasonText } from '../utils/outcomeText';
import '../styles/GameChat.css';

const MAX_MESSAGE_LENGTH = 300;

/**
 * 對局聊天：訊息由對局伺服器推送，送出時伺服器決定發話者與身分（白方、黑方、觀眾）。
 * @param {{gameId: string, game: Object, messages: Array<Object>}} props
 */
const GameChat = ({ gameId, messages }) => {
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const { currentUser } = useAuth();
  const listRef = useRef(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const text = newMessage.trim();
    if (!currentUser || !text || sending) return;
    setSending(true);
    try {
      setError(null);
      await sendChatMessage(gameId, text);
      setNewMessage('');
    } catch (err) {
      setError(`無法發送訊息：${err.message}`);
    } finally {
      setSending(false);
    }
  };

  // Generate system messages for game events
  const getSystemMessage = (message) => {
    // Check if it's a system message
    if (message.isSystem) {
      if (message.type === 'move') {
        const { player, move } = message;
        return (
          <div className="system-message">
            <span className="player-name">{player}</span> 移動了棋子: <span className="move">{move}</span>
          </div>
        );
      }
      
      if (message.type === 'guess') {
        const { player, guess, result } = message;
        return (
          <div className="system-message">
            <span className="player-name">{player}</span> 猜了 <span className="move">{guess}</span>：{result}
          </div>
        );
      }

      if (message.type === 'game-result') {
        const { result, reason } = message;
        return (
          <div className="system-message result-message">
            遊戲結束: <span className="result">{result}</span> - {outcomeReasonText(reason)}
          </div>
        );
      }
      
      const playerActions = {
        'draw-offer': '提出了和棋',
        'draw-accepted': '接受了和棋',
        'draw-declined': '拒絕了和棋',
        resignation: '投降了',
        rematch: '開了再來一局（交換執子）',
      };
      if (playerActions[message.type]) {
        return (
          <div className="system-message">
            <span className="player-name">{message.player}</span> {playerActions[message.type]}
          </div>
        );
      }
      
      return <div className="system-message">{message.text}</div>;
    }
    
    return null;
  };
  
  return (
    <div className="game-chat">
      <div className="chat-header">
        <h3>遊戲聊天</h3>
      </div>
      
      <div className="messages-container" ref={listRef}>
        {messages.length === 0 ? (
          <div className="no-messages">
            還沒有訊息。開始聊天吧！
          </div>
        ) : (
          <>
            {messages.map((message) => {
              const systemMessage = getSystemMessage(message);
              
              if (systemMessage) {
                return <div key={message.id}>{systemMessage}</div>;
              }
              
              const isCurrentUser = message.uid === currentUser?.uid;
              let playerClass = '';
              
              if (message.playerStatus === 'white') {
                playerClass = 'white-player';
              } else if (message.playerStatus === 'black') {
                playerClass = 'black-player';
              } else {
                playerClass = 'spectator';
              }
              
              return (
                <div 
                  key={message.id} 
                  className={`message ${isCurrentUser ? 'own-message' : 'other-message'}`}
                >
                  <div className="message-header">
                    <span className={`username ${playerClass}`}>
                      {message.displayName}
                      {message.playerStatus === 'white' && ' (白方)'}
                      {message.playerStatus === 'black' && ' (黑方)'}
                      {message.playerStatus === 'player1' && ' (玩家1)'}
                      {message.playerStatus === 'player2' && ' (玩家2)'}
                      {message.playerStatus === 'spectator' && ' (觀眾)'}
                    </span>
                  </div>
                  <div className="message-content">
                    {message.text}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
      
      <form className="message-form" onSubmit={handleSendMessage}>
        <input
          type="text"
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="輸入訊息..."
          className="message-input"
          maxLength={MAX_MESSAGE_LENGTH}
          aria-label="聊天訊息"
        />
        <button 
          type="submit" 
          className="send-button"
          disabled={!newMessage.trim() || sending}
        >
          發送
        </button>
      </form>
      
      {error && <div className="error-message">{error}</div>}
    </div>
  );
};

export default GameChat;