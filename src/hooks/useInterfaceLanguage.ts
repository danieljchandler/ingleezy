import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  isInterfaceLanguage,
  loadInterfaceLanguage,
  saveInterfaceLanguage,
  subscribeInterfaceLanguage,
  type InterfaceLanguage,
} from "@/lib/interfaceLanguage";

const QUERY_KEY = "interface-language";

/**
 * The learner's interface language (Arabic / English / hybrid).
 *
 * localStorage answers first so the first frame is right; for a signed-in
 * learner the profile's `interface_language` wins once it loads, so the
 * choice follows them to a new device. Picking a language writes both.
 */
export function useInterfaceLanguage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [language, setLanguageState] = useState<InterfaceLanguage>(loadInterfaceLanguage);
  const dirtyRef = useRef(false);

  useEffect(() => subscribeInterfaceLanguage(() => setLanguageState(loadInterfaceLanguage())), []);

  const { data: remote } = useQuery({
    queryKey: [QUERY_KEY, user?.id],
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<InterfaceLanguage | null> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("interface_language" as never)
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) return null;
      const value = (data as { interface_language?: unknown } | null)?.interface_language;
      return isInterfaceLanguage(value) ? value : null;
    },
  });

  useEffect(() => {
    if (!dirtyRef.current && remote && remote !== loadInterfaceLanguage()) saveInterfaceLanguage(remote);
  }, [remote]);

  const setLanguage = useCallback(
    (value: InterfaceLanguage) => {
      dirtyRef.current = true;
      setLanguageState(value);
      saveInterfaceLanguage(value);
      if (!user) return;
      queryClient.setQueryData([QUERY_KEY, user.id], value);
      void supabase
        .from("profiles")
        .update({ interface_language: value } as never)
        .eq("user_id", user.id)
        .then(({ error }) => {
          if (error) console.warn("Couldn't sync the interface language to the profile:", error.message);
        });
    },
    [user, queryClient],
  );

  return { language, setLanguage };
}
