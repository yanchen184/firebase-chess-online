import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

/** 登入頁：只用遊戲王大廳帳號登入。 */
const Login = () => {
  const { login, currentUser, error: authError } = useAuth();
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const destination = location.state?.from || '/';

  useEffect(() => {
    if (currentUser) navigate(destination, { replace: true });
  }, [currentUser, navigate, destination]);

  const handleLogin = async () => {
    setBusy(true);
    try {
      await login();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white rounded-lg overflow-hidden shadow-lg p-6">
      <h2 className="text-2xl font-bold text-center mb-2">登入西洋棋對戰</h2>
      <p className="text-center text-sm text-gray-600 mb-6">使用遊戲王大廳帳號登入，登入後即可邀請對手對局。</p>

      {authError && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4" role="alert">
          {authError}
        </div>
      )}

      <button
        type="button"
        className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-400 text-white font-bold py-3 px-4 rounded"
        disabled={busy}
        onClick={handleLogin}
      >
        {busy ? '正在登入…' : '用遊戲王大廳帳號登入'}
      </button>
    </div>
  );
};

export default Login;
