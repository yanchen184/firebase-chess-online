import React from 'react';
import { LOBBY_ORIGIN } from '../lobby';
import { outcomeReasonText } from '../utils/outcomeText';

const ICON = { win: '🏆', loss: '♚', neutral: '♞' };

const headline = (game, myColor) => {
  if (game.winner === 'draw') return '和棋';
  if (myColor) return game.winner === myColor ? '你贏了' : '你輸了';
  return `${game.winner === 'white' ? game.white : game.black} 獲勝`;
};

const reasonLine = (game) => {
  const reason = outcomeReasonText(game.winReason);
  if (game.winner === 'draw') return reason;
  return `${reason}・${game.winner === 'white' ? '白方' : '黑方'}勝`;
};

const tone = (game, myColor) => {
  if (game.winner === 'draw' || !myColor) return 'neutral';
  return game.winner === myColor ? 'win' : 'loss';
};

/**
 * 終局面板：勝負、中文原因、再來一局（交換執子）、回對局列表、回大廳。
 * @param {{ game: object, myColor: 'white'|'black'|null, busy: boolean,
 *   onRematch: () => void, onOpenRematch: () => void, onBack: () => void }} props
 */
const GameResultPanel = ({ game, myColor, busy, onRematch, onOpenRematch, onBack }) => {
  const resultTone = tone(game, myColor);
  const icon = game.winner === 'draw' ? '🤝' : ICON[resultTone];

  return (
    <section className={`result-panel result-${resultTone}`} aria-label="對局結果">
      <span className="result-icon" aria-hidden="true">{icon}</span>
      <h3 className="result-title">{headline(game, myColor)}</h3>
      <p className="result-reason">{reasonLine(game)}</p>
      <div className="result-actions">
        {myColor && (game.rematchId ? (
          <button className="result-primary" onClick={onOpenRematch}>前往再戰對局</button>
        ) : (
          <button className="result-primary" onClick={onRematch} disabled={busy}>
            {busy ? '建立中…' : '再來一局（交換執子）'}
          </button>
        ))}
        {!myColor && game.rematchId && (
          <button className="result-primary" onClick={onOpenRematch}>觀看再戰對局</button>
        )}
        <button className="result-secondary" onClick={onBack}>回對局列表</button>
        <a className="result-link" href={LOBBY_ORIGIN}>回遊戲王大廳</a>
      </div>
    </section>
  );
};

export default GameResultPanel;
