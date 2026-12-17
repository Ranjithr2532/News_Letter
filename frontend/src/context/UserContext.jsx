import React, { createContext, useContext, useEffect, useState } from 'react';
import api, {
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  setAuthTokens,
} from '../api/api';

const UserContext = createContext(null);

export const isDualRoleUser = (role) => {
  if (!role || typeof role !== 'string') return false;
  const lower = role.toLowerCase();
  return lower.includes('ch') && lower.includes('gh');
};

export const normalizeUser = (userData, chosenRole = null) => {
  if (!userData) return null;
  const {
    access_token,
    refresh_token,
    token_type,
    expires_in,
    ...cleanUser
  } = userData;

  const isDual = isDualRoleUser(cleanUser.role);
  const active = chosenRole
    ? chosenRole.toUpperCase()
    : cleanUser.activeRole
    ? cleanUser.activeRole.toUpperCase()
    : isDual
    ? 'CH'
    : (cleanUser.role || 'User');

  return {
    ...cleanUser,
    isDualRole: isDual,
    activeRole: active,
  };
};

export const UserProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem('newsletter_user');
    const hasToken = Boolean(getAccessToken() || getRefreshToken());
    if (savedUser && hasToken) {
      try {
        const parsed = JSON.parse(savedUser);
        return normalizeUser(parsed);
      } catch (err) {
        console.error('Failed to parse saved user:', err);
        clearAuthTokens();
      }
    } else if (savedUser && !hasToken) {
      // Legacy session stored before JWT auth was enabled; require fresh login
      localStorage.removeItem('newsletter_user');
    }
    return null;
  });

  useEffect(() => {
    const handleSessionExpired = () => {
      setUser(null);
      clearAuthTokens();
    };
    window.addEventListener('auth:session-expired', handleSessionExpired);
    return () => window.removeEventListener('auth:session-expired', handleSessionExpired);
  }, []);

  const login = (userData, chosenRole = null) => {
    if (userData?.access_token || userData?.refresh_token) {
      setAuthTokens(userData.access_token, userData.refresh_token);
    }
    const normalized = normalizeUser(userData, chosenRole);
    setUser(normalized);
    localStorage.setItem('newsletter_user', JSON.stringify(normalized));
  };

  const switchActiveRole = (newRole) => {
    if (!user || !user.isDualRole) return;
    const updated = normalizeUser(user, newRole);
    setUser(updated);
    localStorage.setItem('newsletter_user', JSON.stringify(updated));
  };

  const logout = () => {
    const rt = getRefreshToken();
    if (rt) {
      api.post('/users/logout', { refresh_token: rt }).catch(() => {});
    }
    setUser(null);
    clearAuthTokens();
    try {
      sessionStorage.clear();
    } catch (e) {
      // ignore
    }
  };

  return (
    <UserContext.Provider value={{ user, login, logout, switchActiveRole }}>
      {children}
    </UserContext.Provider>
  );
};

export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
};

export default UserContext;
