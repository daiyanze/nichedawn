/** The picture a link shows when it is shared: og:image and its relations, for every page the site writes. */
import { html, type Raw } from "../lean/html";

type Lang = "en" | "zh";
/** Drawn at 1200x630; they carry no numbers, so they do not go out of date. */
export const SHARE_IMAGE: Record<Lang, { path: string; alt: string }> = {
  en: { path: "/icons/share.png", alt: "Nichedawn: three meerkats watch a sun built of small tiles rise" },
  zh: { path: "/icons/share-zh.png", alt: "Nichedawn：三只狐獴看着小方块拼成的太阳升起" },
};

export const shareHead = (lang: Lang, origin: string): Raw => html`<meta property="og:site_name" content="Nichedawn">
<meta property="og:image" content="${origin + SHARE_IMAGE[lang].path}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${SHARE_IMAGE[lang].alt}">
<meta name="twitter:card" content="summary_large_image">
`;
