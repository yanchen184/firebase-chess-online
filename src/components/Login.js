import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { goToLobbyLogin, lobbySession } from '../lobby';

const LOBBY_CHECKING = 'checking';
const LOBBY_UNAVAILABLE = 'unavailable';

/** 大廳 session 的狀態：檢查中、連不上、未登入（null）或大廳使用者。 */
const useLobbySession = () => {
  const [lobby, setLobby] = useState(LOBBY_CHECKING);
  useEffect(() => {
    let active = true;
    lobbySession()
      .then((user) => active && setLobby(user || null))
      .catch(() => active && setLobby(LOBBY_UNAVAILABLE));
    return () => {
      active = false;
    };
  }, []);
  return lobby;
};

const LobbySection = ({ lobby, busy, onEnter }) => {
  const buttonClass = 'w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-400 text-white font-bold py-2 px-4 rounded';
  if (lobby === LOBBY_CHECKING) {
    return <button type="button" className={buttonClass} disabled>正在確認大廳帳號…</button>;
  }
  if (lobby === LOBBY_UNAVAILABLE) {
    return (
      <>
        <button type="button" className={buttonClass} disabled>用遊戲王大廳帳號登入</button>
        <p className="text-sm text-gray-600 mt-2">目前連不上遊戲王大廳，請改用下方 Email 登入。</p>
      </>
    );
  }
  if (!lobby) {
    return (
      <button type="button" className={buttonClass} onClick={() => goToLobbyLogin()}>
        用遊戲王大廳帳號登入
      </button>
    );
  }
  return (
    <button type="button" className={buttonClass} disabled={busy} onClick={onEnter}>
      {busy ? '正在登入…' : `以大廳帳號「${lobby.name}」進入`}
    </button>
  );
};

/**
 * Login component that handles user authentication.
 * Allows users to log in with their email and password, or with their 遊戲王大廳 account.
 */
const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [lobbyBusy, setLobbyBusy] = useState(false);
  const lobby = useLobbySession();

  const { login, loginWithLobby, currentUser, error: authError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = location.state?.from || '/';

  const handleLobbyEnter = async () => {
    try {
      setError('');
      setLobbyBusy(true);
      await loginWithLobby();
      navigate(destination, { replace: true });
    } catch (lobbyError) {
      setError(`大廳帳號登入失敗：${lobbyError.message}`);
    } finally {
      setLobbyBusy(false);
    }
  };

  // Redirect if already logged in
  useEffect(() => {
    if (currentUser) {
      navigate(destination, { replace: true });
    }
  }, [currentUser, navigate, destination]);

  // Update local error state when auth error changes
  useEffect(() => {
    if (authError) {
      setError(authError);
    }
  }, [authError]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!email || !password) {
      setError('Please fill out all fields');
      return;
    }
    
    try {
      setError('');
      setLoading(true);
      await login(email, password);
      navigate(destination, { replace: true });
    } catch (error) {
      // Error is handled by the auth context
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white rounded-lg overflow-hidden shadow-lg p-6">
      <h2 className="text-2xl font-bold text-center mb-6">Login</h2>
      
      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4" role="alert">
          <span className="block sm:inline">{error}</span>
        </div>
      )}

      <section aria-label="遊戲王大廳帳號" className="mb-6">
        <LobbySection lobby={lobby} busy={lobbyBusy} onEnter={handleLobbyEnter} />
      </section>

      <p className="text-center text-sm text-gray-500 mb-4">或使用 Email 登入</p>

      <form onSubmit={handleSubmit}>
        <div className="mb-4">
          <label className="block text-gray-700 text-sm font-bold mb-2" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        
        <div className="mb-6">
          <label className="block text-gray-700 text-sm font-bold mb-2" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            type="password"
            className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        
        <div className="flex items-center justify-between">
          <button
            type="submit"
            className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
            disabled={loading}
          >
            {loading ? 'Logging in...' : 'Login'}
          </button>
          
          <div className="text-sm">
            <span className="text-gray-600">Need an account? </span>
            <Link
              to="/register"
              state={location.state}
              className="text-blue-500 hover:text-blue-700"
            >
              Register
            </Link>
          </div>
        </div>
      </form>
    </div>
  );
};

export default Login;