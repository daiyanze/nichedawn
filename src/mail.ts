/**
 * Every mail the site sends: the frame they share, the pieces to fill it with, and sendMail(), the one place that talks
 * to Resend. A template is a function that returns { subject, html, text }; the login code and the notice to whoever
 * runs the site are here, the day's alerts are in alerts.ts. `bun run mails` writes them all to files to look at.
 *
 * Mail programs read little CSS, so each piece carries its light colours inline and the style sheet only adds the dark
 * ones, for the programs that honour prefers-color-scheme. Nothing depends on the picture: many programs hide it.
 */
import { LOGIN } from "./config";
import { HOME } from "./home";

export interface Mail { subject: string; html: string; text: string }
export type MailLang = "en" | "zh";

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const SANS = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',Arial,sans-serif`;
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
/** The site's light colours (web/app.css), by the class that turns each dark. */
const INK = "#0b0b0b", MUTED = "#6b6b6b", LINE = "#e6e6e6", SOFT = "#f5f5f5", PAPER = "#ffffff";
const DARK = `:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme:dark){.paper{background:#0c0c0c!important}.ink{color:#f3f3f3!important}.muted{color:#9a9a9a!important}.line{border-color:#2c2c2c!important}.soft{background:#1c1c1c!important}.btn{background:#f3f3f3!important;color:#0c0c0c!important}.go{background:#4ade80!important}.watch{background:#fbbf24!important}.open{background:#6ea1dc!important}}`;

// ---------------------------------------------------------------- the pieces; all but `button` and `code` take HTML

export const para = (html: string) => `<p class="ink" style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${INK}">${html}</p>`;
export const button = (label: string, href: string) =>
  `<p style="margin:24px 0 0"><a class="btn" href="${esc(href)}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:${INK};color:${PAPER};font-size:15px;line-height:20px;font-weight:500;text-decoration:none">${esc(label)}</a></p>`;
/** Digits to copy: spaced by letter-spacing, so what is copied has no spaces in it. */
export const code = (digits: string) =>
  `<p class="soft ink" style="margin:0 0 20px;padding:18px 12px 18px 20px;border-radius:8px;background:${SOFT};color:${INK};font-family:${MONO};font-size:32px;line-height:40px;font-weight:600;letter-spacing:8px">${esc(digits)}</p>`;
export interface Row { name: string; href?: string; note?: string }
/** A titled list; `tone` is the colour of the dot before the title. */
export const list = (tone: "go" | "watch" | "open", title: string, rows: Row[]) => {
  const dot = { go: "#0a7c2f", watch: "#c97a00", open: "#2f6db5" }[tone];
  return `<h2 class="ink" style="margin:28px 0 4px;font-size:15px;line-height:24px;font-weight:600;color:${INK}"><span class="${tone}" style="display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:4px;background:${dot};vertical-align:1px"></span>${esc(title)}</h2>` +
    rows.map((r) => {
      const name = r.href ? `<a class="ink" href="${esc(r.href)}" style="color:${INK};text-decoration:underline;text-underline-offset:3px">${esc(r.name)}</a>` : esc(r.name);
      return `<div class="line" style="padding:10px 0;border-bottom:1px solid ${LINE}"><div class="ink" style="font-size:15px;line-height:22px;color:${INK}">${name}</div>${r.note ? `<div class="muted" style="font-size:13px;line-height:20px;color:${MUTED}">${esc(r.note)}</div>` : ""}</div>`;
    }).join("");
};

/**
 * The frame: the mark, a title, the pieces, and why the person got it. `preview` is the line a mail list shows after
 * the subject.
 */
export function frame(m: { lang?: MailLang; title: string; preview: string; body: string; why: string }): string {
  return `<!doctype html>
<html lang="${m.lang === "zh" ? "zh-Hans" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(m.title)}</title><style>${DARK}</style></head>
<body class="paper" style="margin:0;padding:0;background:${PAPER};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(m.preview)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" class="paper" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAPER}"><tr><td align="center" style="padding:32px 20px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px"><tr><td align="left" style="font-family:${SANS};overflow-wrap:anywhere">
<p style="margin:0 0 28px;font-size:15px;line-height:28px;font-weight:600"><a class="ink" href="${HOME}" style="color:${INK};text-decoration:none"><img src="${HOME}/icons/icon-192.png" width="28" height="28" alt="" style="display:inline-block;margin-right:10px;border:0;vertical-align:middle">Nichedawn</a></p>
<h1 class="ink" style="margin:0 0 16px;font-size:22px;line-height:30px;font-weight:600;color:${INK}">${esc(m.title)}</h1>
${m.body}
<p class="muted line" style="margin:36px 0 0;padding-top:16px;border-top:1px solid ${LINE};font-size:13px;line-height:20px;color:${MUTED}">${esc(m.why)}</p>
</td></tr></table>
</td></tr></table>
</body></html>
`;
}

// ---------------------------------------------------------------- the mails

/** The six digits that log a person in. `host` is the address they asked on, the only place to type them. */
export function loginCode(lang: MailLang, digits: string, host: string): Mail {
  const t = lang === "zh"
    ? { subject: `${digits} 是你的 Nichedawn 验证码`, title: "你的登录验证码", use: `请在 ${host} 输入，${LOGIN.codeMinutes} 分钟内有效。`, not: "如果不是你要的，忽略这封邮件就好：没有验证码谁也登录不了。", why: "有人在登录页填了这个邮箱，所以你会收到这封邮件。" }
    : { subject: `${digits} is your Nichedawn code`, title: "Your login code", use: `Enter it on ${host} within ${LOGIN.codeMinutes} minutes.`, not: "If you did not ask for it, ignore this mail: nobody can log in without the code.", why: "You got this because someone entered this address on the login page." };
  return {
    subject: t.subject,
    html: frame({ lang, title: t.title, preview: t.use, body: code(digits) + para(esc(t.use)) + para(esc(t.not)), why: t.why }),
    text: `${t.title}\n\n${digits}\n\n${t.use}\n\n${t.not}\n`,
  };
}

/** Something the person who runs the site should look at. */
export function notice(n: { title: string; text: string; action?: { label: string; href: string } }): Mail {
  return {
    subject: `Nichedawn: ${n.title}`,
    html: frame({ title: n.title, preview: n.text, body: para(esc(n.text)) + (n.action ? button(n.action.label, n.action.href) : ""), why: "You got this because this address receives Nichedawn's alerts." }),
    text: `${n.title}\n\n${n.text}\n${n.action ? `\n${n.action.label}: ${n.action.href}\n` : ""}`,
  };
}

// ---------------------------------------------------------------- sending

/** Hands a mail to Resend. Returns what went wrong, or null when it was taken. */
export async function sendMail(key: string, m: Mail & { from: string; to: string[] }, post: typeof fetch = fetch): Promise<string | null> {
  try {
    const r = await post("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: m.from, to: m.to, subject: m.subject, html: m.html, text: m.text }), signal: AbortSignal.timeout(10_000),
    });
    return r.ok ? null : `HTTP ${r.status} ${(await r.text()).slice(0, 200)}`;
  } catch (e) {
    return String((e as Error)?.message ?? e).slice(0, 200);
  }
}

/** "a@x.com, b@x.com" as a list. */
export const addresses = (s: string) => s.split(",").map((a) => a.trim()).filter(Boolean);
