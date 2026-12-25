import { readClip, withClipPreview, type PreviewBackend } from "../../src/lib/clipPreview";

interface Context {
  request: Request;
  params: { videoId: string };
  env: { ASSETS: { fetch(request: URL | Request): Promise<Response> } };
  next(): Promise<Response>;
}

/** The clip page, with the clip's own link preview. Any failure serves the page as it was. */
export const onRequestGet = async ({ request, params, env, next }: Context): Promise<Response> => {
  const page = await next();
  if (!page.ok || !page.headers.get("content-type")?.includes("text/html")) return page;
  try {
    const url = new URL(request.url);
    // Written by the build (vite.config.ts): the address and public key the app itself uses.
    const config = await env.ASSETS.fetch(new URL("/clip-preview.json", url));
    const clip = await readClip(params.videoId, (await config.json()) as PreviewBackend);
    if (!clip) return page;

    const headers = new Headers(page.headers);
    headers.delete("etag");
    headers.delete("content-length");
    const html = await page.clone().text();
    return new Response(withClipPreview(html, clip, url.origin + url.pathname), { status: page.status, headers });
  } catch {
    return page;
  }
};
