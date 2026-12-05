import { useState, useEffect, useCallback } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { FREECHAT_KEY_PREFIX } from '@/lib/storageKeys';
import { initAnalytics, identify, resetAnalytics } from '@/lib/analytics';

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        setLoading(false);
        // Analytics: identify on sign-in, reset on sign-out. No-op if disabled.
        if (event === 'SIGNED_OUT') {
          resetAnalytics();
        } else if (session?.user) {
          void initAnalytics().then(() => identify(session.user.id));
        }
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      if (session?.user) {
        void initAnalytics().then(() => identify(session.user.id));
      } else {
        // Init anonymous analytics for landing-page conversion tracking.
        void initAnalytics();
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const redirectUrl = `${window.location.origin}/`;
    
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl
      }
    });
    return { error };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error };
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    // The free-chat transcript is per user but lives in localStorage: drop it
    // (and the old unscoped key) so the next person on this browser cannot read it.
    try {
      const stale: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(FREECHAT_KEY_PREFIX)) stale.push(key);
      }
      stale.forEach((key) => localStorage.removeItem(key));
    } catch {
      /* storage unavailable: nothing to clear */
    }
    return { error };
  }, []);

  return {
    user,
    session,
    loading,
    signUp,
    signIn,
    signOut,
    isAuthenticated: !!session,
  };
};
