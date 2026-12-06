import React, { useState, useEffect } from 'react';
import { 
  onSnapshot, 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  query, 
  where, 
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../firebase';
import { isInvitedPlayer } from '../services/GameService';
import { useAuth } from '../contexts/AuthContext';
import '../styles/SpectatorsList.css';

/**
 * SpectatorsList component displays all current spectators of a game
 * @param {Object} props - Component props
 * @param {string} props.gameId - The ID of the current game
 * @param {Object} props.game - The game object
 */
const SpectatorsList = ({ gameId, game }) => {
  const [spectators, setSpectators] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const { currentUser } = useAuth();
  
  // Fetch active spectators from Firestore
  useEffect(() => {
    if (!gameId) return;
    
    const spectatorsQuery = query(
      collection(db, 'games', gameId, 'spectators'),
      where('active', '==', true)
    );
    
    const unsubscribe = onSnapshot(
      spectatorsQuery,
      (snapshot) => {
        const spectatorsList = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        setSpectators(spectatorsList);
        setLoading(false);
      },
      (err) => {
        console.error('Error getting spectators:', err);
        setLoading(false);
      }
    );
    
    return () => unsubscribe();
  }, [gameId]);
  
  const isPlayer = Boolean(
    currentUser && game &&
    [game.whitePlayer, game.blackPlayer, game.player1, game.player2]
      .some((player) => player?.uid === currentUser.uid)
  );
  const isPendingInvitee = Boolean(
    currentUser && game && game.status === 'waiting' && isInvitedPlayer(game, currentUser)
  );
  const isParticipant = isPlayer || isPendingInvitee;
  const hasGame = Boolean(game);

  // 非玩家、非待加入的受邀者開啟對局時登記為觀眾，離開時移除紀錄。
  useEffect(() => {
    if (!gameId || !currentUser || !hasGame || isParticipant) return;

    const spectatorRef = doc(db, 'games', gameId, 'spectators', currentUser.uid);
    setDoc(spectatorRef, {
      uid: currentUser.uid,
      displayName: currentUser.displayName || '匿名用戶',
      photoURL: currentUser.photoURL || null,
      active: true,
      joinedAt: serverTimestamp(),
      lastActive: serverTimestamp()
    }).catch((error) => console.error('Error registering as spectator:', error));

    const heartbeat = setInterval(() => {
      setDoc(spectatorRef, { lastActive: serverTimestamp() }, { merge: true })
        .catch((error) => console.error('Error updating spectator heartbeat:', error));
    }, 30000);

    return () => {
      clearInterval(heartbeat);
      deleteDoc(spectatorRef).catch((error) => console.error('Error removing spectator:', error));
    };
  }, [gameId, currentUser, hasGame, isParticipant]);

  // Toggle expanded view
  const toggleExpanded = () => {
    setExpanded(!expanded);
  };
  
  if (loading) {
    return <div className="spectators-list loading">載入觀眾列表...</div>;
  }
  
  return (
    <div className="spectators-list">
      <div className="spectators-header" onClick={toggleExpanded}>
        <h3>觀眾 ({spectators.length})</h3>
        <span className={`toggle-icon ${expanded ? 'expanded' : ''}`}>▼</span>
      </div>
      
      {expanded && (
        <div className="spectators-content">
          {spectators.length === 0 ? (
            <div className="no-spectators">目前沒有觀眾</div>
          ) : (
            <ul className="spectators-items">
              {spectators.map(spectator => (
                <li key={spectator.id} className="spectator-item">
                  {spectator.photoURL && (
                    <img 
                      src={spectator.photoURL} 
                      alt={spectator.displayName} 
                      className="spectator-avatar"
                    />
                  )}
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