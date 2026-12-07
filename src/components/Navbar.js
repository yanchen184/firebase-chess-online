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
    <header className="bg-gray-800 text-white shadow-md">
      <div className="container mx-auto px-4 py-3 flex justify-between items-center">
        <div className="flex items-center">
          <Link to="/" className="text-xl font-bold">
            Chess Game
          </Link>
          <span className="ml-2 text-xs bg-blue-600 px-2 py-1 rounded">{version}</span>
        </div>
        
        <nav>
          <ul className="flex space-x-4">
            {currentUser ? (
              <>
                <li className="px-2">
                  <span className="text-gray-300">
                    {currentUser.displayName}
                  </span>
                </li>
                <li>
                  <button 
                    onClick={handleLogout}
                    className="text-gray-300 hover:text-white"
                  >
                    登出
                  </button>
                </li>
              </>
            ) : (
              <li>
                <Link to="/login" className="text-gray-300 hover:text-white">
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