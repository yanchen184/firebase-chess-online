import React, { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';

import Login from './pages/Login';
import Register from './pages/Register';
import Games from './pages/Games';
import Game from './pages/Game';
import Game1A2B from './pages/Game1A2B';
import GameSelection from './pages/GameSelection';
import Profile from './pages/Profile';
import NotFound from './pages/NotFound';

import Navbar from './components/Navbar';
import PrivateRoute from './components/PrivateRoute';

import './App.css';

/** 依對局的 gameType 轉到對應的對局頁。 */
const GameTypeRouter = () => {
  const { gameId } = useParams();
  const [redirect, setRedirect] = useState(null);

  useEffect(() => {
    let active = true;
    getDoc(doc(db, 'games', gameId))
      .then((snapshot) => {
        if (!active) return;
        if (!snapshot.exists()) {
          setRedirect('/games');
          return;
        }
        const gameType = snapshot.data().gameType || 'chess';
        setRedirect(gameType === '1a2b' ? `/1a2b/${gameId}` : `/chess/${gameId}`);
      })
      .catch((error) => {
        console.error('Error getting game:', error);
        if (active) setRedirect('/games');
      });
    return () => {
      active = false;
    };
  }, [gameId]);

  if (!redirect) {
    return <div className="app-loading">載入中...</div>;
  }
  return <Navigate to={redirect} replace />;
};

const App = () => (
  <div className="app">
    <Navbar />
    <main className="app-content">
      <Routes>
        <Route path="/" element={<PrivateRoute><Games /></PrivateRoute>} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/games" element={<PrivateRoute><Games /></PrivateRoute>} />
        <Route path="/games/new" element={<PrivateRoute><GameSelection /></PrivateRoute>} />
        <Route path="/games/:gameId" element={<PrivateRoute><GameTypeRouter /></PrivateRoute>} />
        <Route path="/chess/:gameId" element={<PrivateRoute><Game /></PrivateRoute>} />
        <Route path="/1a2b/:gameId" element={<PrivateRoute><Game1A2B /></PrivateRoute>} />
        <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </main>
  </div>
);

export default App;
