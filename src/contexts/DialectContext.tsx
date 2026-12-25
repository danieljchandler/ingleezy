import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Dialect } from '@/config';

/**
 * An alias for `Dialect`, kept because most of the app imports the name from
 * here. It used to be its own union of the same three strings, which meant the
 * list of dialects the app supports was written out in five places and could
 * disagree with itself; `src/config.ts` is the one that decides now.
 */
export type DialectModule = Dialect;

interface DialectContextType {
  activeDialect: DialectModule;
  setDialect: (dialect: DialectModule) => void;
}

const DialectContext = createContext<DialectContextType>({
  activeDialect: 'Gulf',
  setDialect: () => {},
});

const STORAGE_KEY = 'ingleezy_dialect_module';

/** Query-key prefixes that depend on the active dialect and should be
 *  invalidated when the user switches dialect. */
const DIALECT_DEPENDENT_KEYS = [
  'due-words',
  'review-stats',
  'all-vocabulary-words',
  'user-vocabulary',
  'topics',
  'lessons',
  'all-words',
  'quiz-pool',
  'smart-notifications',
];

/** Per-dialect accent palette (HSL triplets).
 *  Exposed as --dialect-accent for opt-in components only.
 *  We intentionally do NOT override --primary / --accent / --ring globally —
 *  that washes the entire app in one dialect's hue. */
// Post-brand these are tints of one indigo system, not three hues: the brand
// is deliberately restrained, and the dialect is the learner's L1 — identity
// worth a whisper of variation, not a wash of color.
const DIALECT_THEMES: Record<DialectModule, { accent: string; glow: string }> = {
  Gulf:     { accent: '228 45% 31%', glow: '227 43% 61%' },
  Egyptian: { accent: '224 42% 39%', glow: '227 45% 66%' },
  Yemeni:   { accent: '216 32% 22%', glow: '224 42% 55%' },
};

function applyDialectTheme(dialect: DialectModule) {
  if (typeof document === 'undefined') return;
  const theme = DIALECT_THEMES[dialect];
  const root = document.documentElement;
  try {
    root.style.setProperty('--dialect-accent', theme.accent);
    root.style.setProperty('--dialect-glow', theme.glow);
    // Clean up any previously-applied global overrides from earlier builds.
    root.style.removeProperty('--primary');
    root.style.removeProperty('--accent');
    root.style.removeProperty('--ring');
    root.style.removeProperty('--primary-glow');
    root.dataset.dialect = dialect.toLowerCase();
  } catch {
    // ignore (SSR / restricted iframe)
  }
}

export const DialectProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const [activeDialect, setActiveDialect] = useState<DialectModule>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return (stored === 'Gulf' || stored === 'Egyptian' || stored === 'Yemeni') ? stored : 'Gulf';
    } catch {
      return 'Gulf';
    }
  });

  // On mount, sync from profile if authenticated
  useEffect(() => {
    const syncFromProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data } = await supabase
        .from('profiles' as never)
        .select('preferred_dialect')
        .eq('user_id', user.id)
        .maybeSingle();

      if (data) {
        const dialect = (data as Record<string, unknown>).preferred_dialect;
        if (dialect === 'Gulf' || dialect === 'Egyptian' || dialect === 'Yemeni') {
          setActiveDialect(dialect);
          try { localStorage.setItem(STORAGE_KEY, dialect); } catch {}
        }
      }
    };
    syncFromProfile();
  }, []);

  // Apply theme tokens whenever the active dialect changes (and on mount).
  useEffect(() => {
    applyDialectTheme(activeDialect);
  }, [activeDialect]);

  const setDialect = (dialect: DialectModule) => {
    setActiveDialect(dialect);
    try { localStorage.setItem(STORAGE_KEY, dialect); } catch {}

    // Invalidate only dialect-dependent queries instead of the entire cache
    queryClient.invalidateQueries({
      predicate: (query) => {
        const key = query.queryKey[0];
        return typeof key === 'string' && DIALECT_DEPENDENT_KEYS.includes(key);
      },
    });

    // Persist to profile if authenticated — with error handling
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        supabase
          .from('profiles' as never)
          .update({ preferred_dialect: dialect } as never)
          .eq('user_id', user.id)
          .then(({ error }) => {
            if (error) {
              console.error('Failed to persist dialect preference:', error);
              toast.error('تعذّر حفظ اللهجة');
            }
          });
      }
    });
  };

  return (
    <DialectContext.Provider value={{ activeDialect, setDialect }}>
      {children}
    </DialectContext.Provider>
  );
};

export const useDialect = () => useContext(DialectContext);
