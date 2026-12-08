import React from 'react';
import Dashboard from '../components/Dashboard';

/**
 * Games page component that renders the Dashboard component.
 * This page displays the user's games and allows creating new games.
 * It is protected and requires authentication.
 */
const GamesPage = () => {
  return (
    <div className="max-w-6xl mx-auto px-1 pt-3 pb-8 sm:px-4 sm:pt-9">
      <Dashboard />
    </div>
  );
};

export default GamesPage;
