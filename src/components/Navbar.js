import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

/**
 * Navbar component for the application.
 * Displays the app title, navigation links, and user authentication status.
 * Automatically displays the current version from environment
 */
const Navbar = () => {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();
  // 硬編碼版本號，在構建時會被更新
  const version = '1.0.8';

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  };

  return (
    <header className="bg-[#3b2a1e] text-white shadow-md">
      <div className="container mx-auto px-4 min-h-[56px] sm:min-h-[60px] flex justify-between items-center gap-3">
        <div className="flex items-center">
          <Link to="/" className="text-xl sm:text-[28px] font-bold tracking-tight min-h-[44px] inline-flex items-center">
            <span aria-hidden="true" className="mr-2">♞</span>西洋棋
          </Link>
          <span className="ml-2 sm:ml-6 text-xs sm:text-base font-semibold bg-[#9a6434] px-2 sm:px-3 py-1 rounded-lg">{version}</span>
        </div>
        
        <nav>
          <ul className="flex items-center gap-2">
            {currentUser ? (
              <>
                <li className="px-2">
                  <span className="text-white font-bold sm:text-[20px]">
                    {currentUser.displayName}
                  </span>
                </li>
                <li>
                  <button 
                    onClick={handleLogout}
                    className="min-h-[44px] px-3 rounded-lg text-white font-bold sm:text-[20px] hover:bg-white/10"
                  >
                    登出
                  </button>
                </li>
              </>
            ) : (
              <li>
                <Link to="/login" className="min-h-[44px] px-3 rounded-lg inline-flex items-center text-[#eadfcc] hover:text-white hover:bg-white/10">
                  登入
                </Link>
              </li>
            )}
          </ul>
        </nav>
      </div>
    </header>
  );
};

export default Navbar;