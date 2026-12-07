import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import '../styles/SpectatorsList.css';

/**
 * 正在看這局的觀眾，名單由對局伺服器依 WebSocket 連線推送（不含這局的玩家與受邀者）。
 * @param {{spectators: Array<{uid: string, displayName: string}>}} props
 */
const SpectatorsList = ({ spectators }) => {
  const [expanded, setExpanded] = useState(false);
  const { currentUser } = useAuth();

  return (
    <div className="spectators-list">
      <div className="spectators-header" onClick={() => setExpanded(!expanded)}>
        <h3>觀眾 ({spectators.length})</h3>
        <span className={`toggle-icon ${expanded ? 'expanded' : ''}`}>▼</span>
      </div>

      {expanded && (
        <div className="spectators-content">
          {spectators.length === 0 ? (
            <div className="no-spectators">目前沒有觀眾</div>
          ) : (
            <ul className="spectators-items">
              {spectators.map((spectator) => (
                <li key={spectator.uid} className="spectator-item">
                  <span className="spectator-name">
                    {spectator.displayName}
                    {spectator.uid === currentUser?.uid && ' (你)'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default SpectatorsList;
