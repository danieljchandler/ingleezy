import { useQuery } from "@tanstack/react-query";

/**
 * Whether Google sign-in is switched on for this project.
 *
 * It is a setting in Supabase, not in this code. While it is off, the button
 * sends people to a page of raw error text, so the form asks first and shows
 * the button only on a yes. Turning the provider on needs no release.
 */
export function useGoogleSignIn(): boolean {
  const { data } = useQuery({
    queryKey: ["auth-providers"],
    queryFn: async (): Promise<boolean> => {
      try {
        const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL as string}/auth/v1/settings`, {
          headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string },
        });
        const settings = (await res.json()) as { external?: { google?: unknown } };
        return settings.external?.google === true;
      } catch {
        // The email form works either way, so this is not worth an error.
        return false;
      }
    },
    staleTime: 60 * 60_000,
  });
  return data === true;
}
