import { createContext, useContext, useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['me'],
    queryFn: () => get('/auth/me'),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const user = data?.user ?? null;

  const setUser = useCallback((u) => qc.setQueryData(['me'], { user: u }), [qc]);

  const login = useCallback(
    async (email, password, remember) => {
      const res = await post('/auth/login', { email, password, remember });
      if (res.mfaRequired) return { mfaRequired: true };
      setUser(res.user);
      return { user: res.user };
    },
    [setUser]
  );

  const verifyMfa = useCallback(
    async (code) => {
      const res = await post('/auth/login/mfa', { code });
      setUser(res.user);
      return res.user;
    },
    [setUser]
  );

  const logout = useCallback(async () => {
    try {
      await post('/auth/logout');
    } finally {
      qc.clear();
      setUser(null);
    }
  }, [qc, setUser]);

  const value = useMemo(
    () => ({ user, loading: isLoading, login, verifyMfa, logout, setUser, refresh: refetch }),
    [user, isLoading, login, verifyMfa, logout, setUser, refetch]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

/** المسار الافتراضي بعد تسجيل الدخول حسب نوع الحساب */
export function homeFor(user) {
  if (!user) return '/';
  if (!user.emailVerified) return '/verify-email';
  if (user.role === 'admin') return user.mfaSetupRequired ? '/account/security' : '/admin';
  if (user.role === 'company') return user.company ? '/company' : '/company/onboarding';
  return '/account';
}
