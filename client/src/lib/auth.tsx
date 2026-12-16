import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '../types';
import { supabase } from './supabase';

type AuthResult = 'done' | 'confirm-email';

interface AuthValue {
  /** Null for visitors with no session. Guests who have voted have an anonymous user. */
  user: User | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<{ id: string; role: 'user' | 'admin'; name: string } | null>(null);
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionReady(true);
    });
    // Keep this callback synchronous: Supabase calls made inside it can deadlock.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const authUser = session?.user ?? null;
  const userId = authUser?.id ?? null;

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }
    let alive = true;
    supabase
      .from('profiles')
      .select('role, display_name')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setProfile({ id: userId, role: data?.role === 'admin' ? 'admin' : 'user', name: data?.display_name ?? '' });
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const login = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const register = useCallback(async (email: string, password: string, name: string): Promise<AuthResult> => {
    const { data: current } = await supabase.auth.getSession();
    if (current.session?.user.is_anonymous) {
      // Upgrade the guest session in place: same user id, so their votes stay theirs.
      const { data, error } = await supabase.auth.updateUser({ email, password, data: { name } });
      if (error) throw error;
      return data.user?.email ? 'done' : 'confirm-email';
    }
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name } } });
    if (error) throw error;
    return data.session ? 'done' : 'confirm-email';
  }, []);

  const logout = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  // "Ready" waits for the profile, so admin screens never flash the wrong state.
  // A guest has no profile worth waiting for: their first vote must not make the page reload itself.
  const profileLoaded = !userId || !!authUser?.is_anonymous || profile?.id === userId;
  const user = useMemo<User | null>(
    () =>
      authUser && profileLoaded
        ? {
            id: authUser.id,
            email: authUser.email ?? null,
            name: profile?.name ?? '',
            isAnonymous: !!authUser.is_anonymous,
            role: profile?.role ?? 'user',
          }
        : null,
    [authUser, profile, profileLoaded],
  );

  const value = useMemo(
    () => ({ user, ready: sessionReady && profileLoaded, login, register, logout }),
    [user, sessionReady, profileLoaded, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
