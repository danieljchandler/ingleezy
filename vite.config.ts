import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { readFileSync } from "fs";
import { componentTagger } from "lovable-tagger";
import { buildRobots, buildSitemap, indexablePaths } from "./scripts/seo";
// The route manifest lives under src/test because that is what diffs it against
// App.tsx, but it is the app's list of routes rather than a fixture — which is
// exactly what a sitemap needs, and why a page added later ends up in the
// sitemap without anyone maintaining a second list. Build-time only; nothing
// here reaches the bundle.
import { ROUTES } from "./src/test/support/routes/manifest";

/**
 * There is no hardcoded Supabase fallback here, and there must not be one.
 *
 * There used to be: project `ovscskaijvclaxelkdyf` and its live anon key, so
 * that a preview whose env injection arrived late still booted. That was safe
 * in Hakiya, where it pointed at Hakiya's own backend. Ingleezy inherited it in
 * the fork — the project's anon key is stamped 22 January 2026, the day before
 * this repo's first migration and seven months before the fork — so the same
 * three lines meant something entirely different here: an Ingleezy dev server
 * started without env vars read and wrote *Hakiya's production database*, and
 * the app looked like it was working the whole time.
 *
 * `RETARGET.md` is explicit that Ingleezy runs its own Supabase project. Until
 * one is linked the correct behaviour is no backend at all: with nothing
 * injected, `src/integrations/supabase/client.ts` throws by name on first
 * import, which is a better preview than a working app attached to someone
 * else's data.
 */
const ROOT_ENV = (() => {
  // Read explicitly rather than through Vite: `envDir` points at an empty
  // directory (see below), so a root .env — the file README tells developers to
  // create, and the one .env.example is a template for — is otherwise ignored.
  // A plain read does not join Vite's config-watch set, so this does not
  // reintroduce the restart loop that `envDir` exists to avoid.
  try {
    return Object.fromEntries(
      readFileSync(path.resolve(__dirname, ".env"), "utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"))
        .map((line) => {
          const at = line.indexOf("=");
          return at === -1
            ? []
            : [line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^["']|["']$/g, "")];
        })
        .filter((pair) => pair.length === 2),
    ) as Record<string, string>;
  } catch {
    return {} as Record<string, string>; // no .env is the normal case in CI
  }
})();

/** process.env first, so Playwright's fake-host overrides and CI always win. */
const fromEnv = (...names: string[]) =>
  names.map((name) => process.env[name] ?? ROOT_ENV[name]).find((value) => value) ?? undefined;

const supabaseProjectId = fromEnv("VITE_SUPABASE_PROJECT_ID", "SUPABASE_PROJECT_ID");

const supabaseUrl =
  fromEnv("VITE_SUPABASE_URL", "SUPABASE_URL") ??
  (supabaseProjectId ? `https://${supabaseProjectId}.supabase.co` : undefined);

const supabasePublishableKey = fromEnv(
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_ANON_KEY",
  "SUPABASE_ANON_KEY",
);

const vapidPublicKey = fromEnv("VITE_VAPID_PUBLIC_KEY", "VAPID_PUBLIC_KEY") ?? "";

/**
 * The public origin this deployment answers on, e.g. `https://ingleezy.app`.
 *
 * robots.txt, sitemap.xml and the share image's URL use it, and all three
 * degrade honestly without it (see scripts/seo.mjs). It is read here rather
 * than injected into the bundle because nothing in the app needs to know its
 * own hostname.
 */
const publicSiteUrl = fromEnv("VITE_PUBLIC_SITE_URL", "PUBLIC_SITE_URL");

/**
 * Emits robots.txt, and sitemap.xml when there is an origin to put in it.
 *
 * These were static files in `public/` until now, still carrying Hakiya's
 * domain on every line eight months after the fork — the kind of thing that is
 * only ever noticed by whoever finds the wrong site in a search result. A
 * generated pair cannot drift from the routes, and the domain is one variable.
 */
function seoFiles(): Plugin {
  return {
    name: "ingleezy-seo-files",
    apply: "build",
    // Link-preview crawlers want an absolute og:image. With no origin the
    // relative path stays: still right for anyone who resolves it.
    transformIndexHtml(html) {
      if (!publicSiteUrl) return html;
      const origin = publicSiteUrl.replace(/\/$/, "");
      return html.replace(/content="\/og-image\.jpg"/g, `content="${origin}/og-image.jpg"`);
    },
    generateBundle() {
      // For functions/discover/[videoId].ts, which runs outside the bundle.
      // Both values are already public in the app's own code.
      if (supabaseUrl && supabasePublishableKey) {
        this.emitFile({
          type: "asset",
          fileName: "clip-preview.json",
          source: JSON.stringify({ url: supabaseUrl, key: supabasePublishableKey }),
        });
      }

      this.emitFile({
        type: "asset",
        fileName: "robots.txt",
        source: buildRobots(publicSiteUrl),
      });

      if (!publicSiteUrl) {
        this.warn(
          "VITE_PUBLIC_SITE_URL is not set, so no sitemap.xml was written and " +
            "robots.txt carries no Sitemap: line. Set it to the public origin " +
            "(e.g. https://ingleezy.app) when the domain is decided.",
        );
        return;
      }

      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: buildSitemap(publicSiteUrl, indexablePaths(ROUTES)),
      });
    },
  };
}

// https://vitejs.dev/config/ — cache bust v5
export default defineConfig(({ mode }) => ({
  // Lovable Cloud can rewrite the root .env after backend changes, which makes
  // Vite restart the preview server. Keep Vite env discovery on an isolated
  // directory and inject the required client vars ourselves instead — from
  // process.env, then from a root .env read by hand above.
  envDir: ".vite-env",
  server: {
    host: "0.0.0.0",
    port: 8080,
    hmr: {
      protocol: "wss",
      clientPort: 443,
      overlay: false,
    },
    headers: {
      "Permissions-Policy": "microphone=*",
    },
  },
  define: {
    // Backend env vars MUST be available at build time. Accept both the
    // Vite-prefixed names and Lovable Cloud's standard secret names. Each is
    // injected only when it has a value: an absent var must stay absent so
    // client.ts can say so, rather than being defined as something wrong.
    ...(supabaseProjectId
      ? { 'import.meta.env.VITE_SUPABASE_PROJECT_ID': JSON.stringify(supabaseProjectId) }
      : {}),
    ...(supabaseUrl
      ? { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(supabaseUrl) }
      : {}),
    ...(supabasePublishableKey
      ? { 'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(supabasePublishableKey) }
      : {}),
    ...(supabasePublishableKey
      ? { 'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(supabasePublishableKey) }
      : {}),
    // Web push VAPID public key. Injected the same way as the Supabase vars
    // because `envDir` points away from the repo root, so a root .env is not
    // read. Deliberately no fallback: when it's unset the value is the empty
    // string, usePushNotifications reports itself unsupported, and the Settings
    // toggle hides rather than offering something that can't work.
    'import.meta.env.VITE_VAPID_PUBLIC_KEY': JSON.stringify(vapidPublicKey),
  },
  plugins: [react(), mode === "development" && componentTagger(), seoFiles()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    minify: 'esbuild',
    rollupOptions: {
      output: {
        // Split large, stable vendor libraries into their own cacheable chunks
        // so they aren't duplicated across route chunks and don't invalidate on
        // app-code changes. recharts (+ d3) is isolated so it loads only for the
        // routes that render charts (e.g. /analytics), not the whole app.
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-supabase": ["@supabase/supabase-js"],
          "vendor-query": ["@tanstack/react-query"],
          "vendor-charts": ["recharts"],
        },
      },
    },
  },
  esbuild: mode === 'production' ? {
    drop: ['console', 'debugger'],
  } : undefined,
}));
