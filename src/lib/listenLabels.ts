import type { ListenFormat, ListenLength } from "@/hooks/useListen";

/** What an episode's stored format and length are called, on the shelf and on the episode. */
export const FORMAT_META: Record<ListenFormat, { label: string; blurb: string }> = {
  podcast: { label: "بودكاست", blurb: "حوار بين مقدّمين" },
  ted: { label: "محاضرة تِد", blurb: "متحدث واحد وفكرة واحدة" },
  interview: { label: "مقابلة", blurb: "مقدّم وضيف خبير" },
  story: { label: "قصة", blurb: "سرد فيه حوار" },
};

export const LENGTH_META: Record<ListenLength, { label: string; sub: string }> = {
  short: { label: "قصيرة", sub: "١–٢ دقيقة" },
  medium: { label: "متوسطة", sub: "٣–٥ دقائق" },
  long: { label: "طويلة", sub: "٦–١٠ دقائق" },
};
