import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { restoreSession, signInWithLobby, signOut } from '../api';
import { goToLobbyLogin, lobbyLogout, lobbySession } from '../lobby';

export const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

/**
 * 登入只走遊戲王大廳：currentUser 是對局伺服器驗過大廳票證後給的 { uid, displayName }。
 */
export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    restoreSession()
      .then((player) => {
        if (active) setCurrentUser(player);
      })
      .catch((err) => {
        if (active) setError(`無法連到遊戲王大廳：${err.message}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  /** 大廳已登入時直接換 session；未登入時轉到大廳登入頁，登入後回到目前網址。 */
  const login = useCallback(async () => {
    setError('');
    let lobbyUser;
    try {
      lobbyUser = await lobbySession();
    } catch (err) {
      setError(`無法連到遊戲王大廳：${err.message}`);
      return;
    }
    if (!lobbyUser) {
      await goToLobbyLogin();
      return;
    }
    try {
      setCurrentUser(await signInWithLobby());
    } catch (err) {
      setError(`大廳帳號登入失敗：${err.message}`);
    }
  }, []);

  /** 同時登出對局伺服器與大廳，回登入頁時不會自動帶入同一個大廳帳號。 */
  const logout = useCallback(async () => {
    await signOut();
    setCurrentUser(null);
    await lobbyLogout();
  }, []);

  const value = { currentUser, login, logout, error, loading };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
