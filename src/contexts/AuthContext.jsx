import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(async ({ data: { session: existingSession } }) => {
      // Auto-login as owner: if no session, sign in using credentials from env vars.
      // Single-tenant by design — anyone reaching the app becomes the owner.
      if (!existingSession) {
        const autoEmail = import.meta.env.VITE_AUTO_LOGIN_EMAIL;
        const autoPassword = import.meta.env.VITE_AUTO_LOGIN_PASSWORD;
        if (autoEmail && autoPassword) {
          try {
            const { data, error } = await supabase.auth.signInWithPassword({
              email: autoEmail,
              password: autoPassword,
            });
            if (!error && data?.session) {
              setSession(data.session);
              setUser(data.session.user);
              setLoading(false);
              return;
            }
            console.warn('[AuthContext] Auto-login failed:', error?.message);
          } catch (e) {
            console.warn('[AuthContext] Auto-login threw:', e?.message);
          }
        } else {
          console.warn('[AuthContext] VITE_AUTO_LOGIN_EMAIL / VITE_AUTO_LOGIN_PASSWORD not set — app will not auto-login.');
        }
      }

      setSession(existingSession);
      setUser(existingSession?.user ?? null);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
