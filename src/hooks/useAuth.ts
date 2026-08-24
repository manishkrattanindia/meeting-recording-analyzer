import { useState, useEffect, useCallback } from 'react';

const TOKEN_KEY = 'meeting_analyzer_token';
const USERNAME_KEY = 'meeting_analyzer_username';

interface AuthState {
  isAuthenticated: boolean;
  isLoading: boolean;
  username: string | null;
  token: string | null;
}

export function useAuth() {
  const [authState, setAuthState] = useState<AuthState>({
    isAuthenticated: false,
    isLoading: true,
    username: null,
    token: null,
  });

  // Verify token on mount
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    const username = localStorage.getItem(USERNAME_KEY);

    if (!token) {
      setAuthState({ isAuthenticated: false, isLoading: false, username: null, token: null });
      return;
    }

    // Verify token with backend
    fetch('/api/auth/verify', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setAuthState({ isAuthenticated: true, isLoading: false, username: data.username || username, token });
        } else {
          // Token expired or invalid - clear storage
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(USERNAME_KEY);
          setAuthState({ isAuthenticated: false, isLoading: false, username: null, token: null });
        }
      })
      .catch(() => {
        // Network error - still allow if token exists (offline-friendly)
        // But invalidate if we're online and it failed
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USERNAME_KEY);
        setAuthState({ isAuthenticated: false, isLoading: false, username: null, token: null });
      });
  }, []);

  const login = useCallback((token: string, username: string) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USERNAME_KEY, username);
    setAuthState({ isAuthenticated: true, isLoading: false, username, token });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USERNAME_KEY);
    setAuthState({ isAuthenticated: false, isLoading: false, username: null, token: null });
  }, []);

  return {
    ...authState,
    login,
    logout,
  };
}

/**
 * Helper to get the auth token for API requests.
 * Attach this to fetch calls as: headers: { Authorization: getAuthHeader() }
 */
export function getAuthHeader(): string {
  const token = localStorage.getItem(TOKEN_KEY);
  return token ? `Bearer ${token}` : '';
}
