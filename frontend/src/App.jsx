import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { UserProvider } from './context/UserContext';
import { ThemeProvider } from './context/ThemeContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Periods from './pages/Periods';
import Categories from './pages/Categories';
import Customize from './pages/Customize';
import Analytics from './pages/Analytics';
import './index.css';

function App() {
  return (
    <ThemeProvider>
      <UserProvider>
        <Router>
          <Routes>
            {/* Public Route - Login */}
            <Route path="/" element={<Login />} />

            {/* Authenticated Routes wrapped in Layout */}
            <Route element={<Layout />}>
              <Route path="/periods" element={<Periods />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/categories/:periodId" element={<Categories />} />
              <Route path="/customize" element={<Customize />} />
              <Route path="/admin" element={<Navigate to="/customize" replace />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Router>
      </UserProvider>
    </ThemeProvider>
  );
}

export default App;
