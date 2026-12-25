import { useState, useEffect, useCallback } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { FREECHAT_KEY_PREFIX } from '@/lib/storageKeys';
import { initAnalytics, identify, resetAnalytics } from '@/lib/analytics';

/** How long the first check may take before the app says it is slow. */
export const SESSION_CHECK_MS = 8000;

/** Whether this browser still holds a sign-in. supabase-js removes it when the server refuses it. */
export function hasStoredSession(): boolean {
  try {
    return Object.keys(localStorage).some((key) => /^sb-.+-auth-token$/.test(key));
  } catch {
    return false;
  }
}

/** Forget the sign-in on this browser without asking the server, for when it cannot answer. */
export function forgetStoredSession(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (/^sb-.+-auth-token/.test(key)) localStorage.removeItem(key);
    }
  } catch {
    /* storage unavailable: nothing to forget */
  }
}

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  // The first check is taking too long, or could not reach the server. The
  // learner is neither signed in nor out: `loading` stays true so no page
  // sends them to the sign-in form, and SessionStalledNotice offers a way on.
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setStalled(true), SESSION_CHECK_MS);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    const settle = (session: Session | null) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      setStalled(false);
    };

    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        // No session, yet the browser still holds one: the token could not be
        // renewed because the server did not answer. supabase-js keeps trying,
        // and TOKEN_REFRESHED settles this when it gets through.
        if (event === 'INITIAL_SESSION' && !session && hasStoredSession()) {
          setStalled(true);
          return;
        }
        settle(session);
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
      if (!session && hasStoredSession()) {
        setStalled(true);
        return;
      }
      settle(session);
      if (session?.user) {
        void initAnalytics().then(() => identify(session.user.id));
      } else {
        // Init anonymous analytics for landing-page conversion tracking.
        void initAnalytics();
      }
    }).catch((error) => {
      console.error('Could not read the session', error);
      setStalled(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const redirectUrl = `${window.location.origin}/`;
    
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl
      }
    });
    // No session and no error means the address has to be confirmed first. An
    // address that already has an account gets no error either (Auth does not
    // say which addresses exist); the user it answers has no identities.
    const identities = data?.user?.identities;
    const hasSession = Boolean(data?.session);
    return {
      error,
      hasSession,
      alreadyRegistered: !error && !hasSession && Array.isArray(identities) && identities.length === 0,
    };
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
    /** Still `loading`, and it has been long enough to say so. */
    stalled: loading && stalled,
    signUp,
    signIn,
    signOut,
    isAuthenticated: !!session,
  };
};
