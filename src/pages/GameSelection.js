import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { createGame, parseInvite } from '../services/GameService';
import '../styles/GameSelection.css';

/**
 * GameSelection component for selecting game type and creating a new game
 */
const GameSelection = () => {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  
  const [selectedGame, setSelectedGame] = useState('chess');
  const [opponentCode, setOpponentCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Available game types
  const gameTypes = [
    { 
      id: 'chess', 
      name: '西洋棋', 
      description: '經典的國際象棋遊戲，完整實現所有規則包括王車易位、吃過路兵等。',
      icon: '♞'
    },
    { 
      id: '1a2b', 
      name: '1A2B 猜數字', 
      description: '系統出一個4位不同數字的答案，雙方輪流猜，先猜中的獲勝。A表示數字和位置都對，B表示數字對但位置錯。',
      icon: '🔢'
    }
  ];
  
  const handleSelectGame = (gameId) => {
    setSelectedGame(gameId);
  };
  
  const handleCreateGame = async (e) => {
    e.preventDefault();
    
    if (!currentUser) {
      setError('請先登入');
      return;
    }
    
    let opponent;
    try {
      opponent = parseInvite(opponentCode);
    } catch (err) {
      setError(err.message);
      return;
    }

    try {
      setLoading(true);
      setError('');
      const game = await createGame(selectedGame, opponent);
      navigate(`/games/${game.id}`);
    } catch (err) {
      setError(`建立對局失敗：${err.message}`);
    } finally {
      setLoading(false);
    }
  };
  
  const handleCancel = () => {
    navigate('/games');
  };
  
  return (
    <div className="game-selection-page">
      <h2>選擇遊戲類型</h2>
      
      <div className="game-types-grid">
        {gameTypes.map(game => (
          <div 
            key={game.id}
            className={`game-type-card ${selectedGame === game.id ? 'selected' : ''}`}
            onClick={() => handleSelectGame(game.id)}
          >
            <div className="game-icon">{game.icon}</div>
            <div className="game-info">
              <h3>{game.name}</h3>
              <p>{game.description}</p>
            </div>
          </div>
        ))}
      </div>
      
      <div className="create-game-form">
        <h3>邀請對手</h3>
        <form onSubmit={handleCreateGame}>
          <div className="form-group">
            <label htmlFor="opponent-code">對手玩家代碼</label>
            <input
              id="opponent-code"
              type="text"
              autoComplete="off"
              value={opponentCode}
              onChange={(e) => setOpponentCode(e.target.value)}
              placeholder="對方「我的對局」頁上的玩家代碼"
              required
            />
          </div>
          
          {error && <div className="error-message">{error}</div>}
          
          <div className="form-actions">
            <button 
              type="button" 
              className="cancel-button"
              onClick={handleCancel}
            >
              取消
            </button>
            
            <button 
              type="submit" 
              className="create-button"
              disabled={loading}
            >
              {loading ? '創建中...' : '創建遊戲'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default GameSelection;