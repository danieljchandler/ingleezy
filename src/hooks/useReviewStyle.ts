import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  isReviewStyle,
  loadReviewStyle,
  saveReviewStyle,
  subscribeReviewStyle,
  type ReviewStyle,
} from "@/lib/reviewStyle";

const QUERY_KEY = "review-style";

export function useReviewStyle() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [style, setStyleState] = useState<ReviewStyle>(loadReviewStyle);
  const dirtyRef = useRef(false);

  useEffect(() => subscribeReviewStyle(() => setStyleState(loadReviewStyle())), []);

  const { data: remote } = useQuery({
    queryKey: [QUERY_KEY, user?.id],
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<ReviewStyle | null> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("review_style" as never)
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) return null;
      const value = (data as { review_style?: unknown } | null)?.review_style;
      return isReviewStyle(value) ? value : null;
    },
  });

  useEffect(() => {
    if (!dirtyRef.current && remote && remote !== loadReviewStyle()) saveReviewStyle(remote);
  }, [remote]);

  const setStyle = useCallback(
    (value: ReviewStyle) => {
      dirtyRef.current = true;
      setStyleState(value);
      saveReviewStyle(value);
      if (!user) return;
      queryClient.setQueryData([QUERY_KEY, user.id], value);
      void supabase
        .from("profiles")
        .update({ review_style: value } as never)
        .eq("user_id", user.id)
        .then(({ error }) => {
          if (error) console.warn("Couldn't sync the review style to the profile:", error.message);
        });
    },
    [user, queryClient],
  );

  return { style, setStyle };
}
