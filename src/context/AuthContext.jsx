'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  persistAuthSession,
  clearAuthSession,
  getSession,
  isTokenExpired,
  AUTH_UNAUTHORIZED_EVENT,
} from '../lib/authSession';
import { setToken, clearToken } from '../lib/api';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';
const AUTH_BASE = import.meta.env.VITE_AUTH_BASE_URL || API_BASE;

const AuthContext = createContext();
export function useAuth() { return useContext(AuthContext); }

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setTokenState] = useState(null);
  const [authState, setAuthState] = useState('unknown');
  const [authMessage, setAuthMessage] = useState('');
  const [isInitialized, setIsInitialized] = useState(false);

  const applySession = useCallback((tgUser, accessToken) => {
    setToken(accessToken);
    setTokenState(accessToken);
    setUser(tgUser);
    persistAuthSession({ user: tgUser, accessToken });
  }, []);

  const failSession = useCallback((err) => {
    clearAuthSession();
    clearToken();
    setUser(null);
    setTokenState(null);
    setAuthState(err?.status === 401 ? 'unauthorized' : 'offline');
    setAuthMessage(err?.message || '인증에 실패했습니다.');
  }, []);

  // 유효한 토큰을 백엔드 /api/auth/refresh로 슬라이딩 갱신
  const refreshSession = useCallback(async (currentToken, currentUser) => {
    if (!currentToken) return;
    try {
      const res = await fetch(`${AUTH_BASE}/api/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${currentToken}`,
        },
      });

      if (res.status === 401 || res.status === 403) {
        failSession({
          status: 401,
          message: '세션이 만료되었습니다. 다시 로그인해 주세요.',
        });
        return;
      }

      if (!res.ok) return;

      const data = await res.json();
      if (data.access_token) {
        const nextUser = currentUser ? { ...currentUser, ...data.user } : data.user;
        applySession(nextUser, data.access_token);
      }
    } catch {
      // 일시적인 네트워크 오류 시 기존 유효 세션은 유지
    }
  }, [applySession, failSession]);

  useEffect(() => {
    const sess = getSession();
    if (sess.token) {
      if (isTokenExpired(sess.token)) {
        failSession({
          status: 401,
          message: '세션이 만료되었습니다. 다시 로그인해 주세요.',
        });
      } else {
        setToken(sess.token);
        setTokenState(sess.token);
        setUser(sess.user);
        setAuthState('ready');
        // 접속 시 백그라운드에서 슬라이딩 세션 갱신
        refreshSession(sess.token, sess.user);
      }
    }
    setIsInitialized(true);
  }, [failSession, refreshSession]);

  // API 요청 중 401 발생 시 즉시 로그인 화면으로 전환
  useEffect(() => {
    const handleUnauthorized = (event) => {
      failSession({
        status: 401,
        message: event?.detail?.message || '세션이 만료되었습니다. 다시 로그인해 주세요.',
      });
    };

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [failSession]);

  // 탭으로 복귀했을 때 만료 여부 확인 및 슬라이딩 갱신
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const sess = getSession();
      if (!sess.token) return;
      if (isTokenExpired(sess.token)) {
        failSession({
          status: 401,
          message: '세션이 만료되었습니다. 다시 로그인해 주세요.',
        });
      } else {
        refreshSession(sess.token, sess.user);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [failSession, refreshSession]);

  const authenticate = async (tgUser) => {
    setAuthState('pending');
    setAuthMessage('');

    try {
      const res = await fetch(`${AUTH_BASE}/api/auth/telegram`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tgUser),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw { status: res.status, message: err.detail || `인증 실패 (${res.status})` };
      }

      const data = await res.json();

      // 관리자 체크: is_admin 필드 확인
      if (!data.user?.is_admin) {
        throw { status: 403, message: '관리자 권한이 필요합니다. 승인된 관리자만 접근할 수 있습니다.' };
      }

      applySession(tgUser, data.access_token);
      setAuthState('ready');
    } catch (err) {
      console.error('Auth failed:', err);
      failSession(err);
    }
  };

  const login = (tgUser) => authenticate(tgUser);

  const logout = () => {
    clearAuthSession();
    clearToken();
    setUser(null);
    setTokenState(null);
    setAuthState('unknown');
    setAuthMessage('');
  };

  return (
    <AuthContext.Provider value={{ user, token, authState, authMessage, login, logout, isInitialized }}>
      {children}
    </AuthContext.Provider>
  );
}
