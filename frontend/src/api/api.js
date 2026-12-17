import axios from 'axios';

const baseURL = 'http://172.18.100.55:8000';

const ACCESS_TOKEN_KEY = 'newsletter_access_token';
const REFRESH_TOKEN_KEY = 'newsletter_refresh_token';
const USER_STORAGE_KEY = 'newsletter_user';

export const getAccessToken = () => {
  try {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
};

export const getRefreshToken = () => {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setAuthTokens = (accessToken, refreshToken) => {
  try {
    if (accessToken) localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  } catch {
    // ignore storage errors
  }
};

export const clearAuthTokens = () => {
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
};

const api = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
});

const PUBLIC_AUTH_PATHS = [
  '/users/login',
  '/users/refresh',
  '/users/logout',
  '/users/request-otp',
  '/users/verify-otp',
  '/users/update-password',
];

const isPublicAuthUrl = (url = '') => {
  const cleanUrl = String(url).split('?')[0];
  return PUBLIC_AUTH_PATHS.some((path) => cleanUrl === path || cleanUrl.endsWith(path));
};

// Attach JWT access token automatically on every protected request
api.interceptors.request.use(
  (config) => {
    if (!isPublicAuthUrl(config.url)) {
      const token = getAccessToken();
      if (token) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Shared promise so parallel 401 responses trigger only one /users/refresh call
let refreshPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;

    if (
      status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      isPublicAuthUrl(originalRequest.url)
    ) {
      return Promise.reject(error);
    }

    const currentRefreshToken = getRefreshToken();
    if (!currentRefreshToken) {
      clearAuthTokens();
      window.dispatchEvent(new Event('auth:session-expired'));
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      if (!refreshPromise) {
        refreshPromise = axios
          .post(`${baseURL}/users/refresh`, { refresh_token: currentRefreshToken })
          .then((res) => {
            const { access_token, refresh_token } = res.data || {};
            if (!access_token || !refresh_token) {
              throw new Error('Malformed refresh token response');
            }
            setAuthTokens(access_token, refresh_token);
            return access_token;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      const newAccessToken = await refreshPromise;
      originalRequest.headers = originalRequest.headers || {};
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return api(originalRequest);
    } catch (refreshErr) {
      clearAuthTokens();
      window.dispatchEvent(new Event('auth:session-expired'));
      return Promise.reject(refreshErr);
    }
  }
);

export { baseURL };
export default api;
