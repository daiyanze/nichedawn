/**
 * Every mail the site sends: the frame they share, the pieces to fill it with, and sendMail(), which hands one to
 * Cloudflare Email Service. A template is a function that returns { subject, html, text }; the login code and the notice to whoever runs the site are here, the day's alerts are in
 * alerts.ts. `bun run mails` writes them all to files to look at.
 *
 * A mail reads like a short letter: the meerkat on its horizon, then what happened. No boxes, no buttons, nothing said
 * twice. Figures stand in one column.
 *
 * Mail programs read little CSS, so each piece carries its light colours inline and the style sheet only adds the dark
 * ones, for the programs that honour prefers-color-scheme. Nothing depends on the picture: many programs hide it.
 */
import { LOGIN } from "./config";
import { HOME } from "./home";
import type { Tongue, Versions } from "./me";

export interface Mail { subject: string; html: string; text: string; headers?: Record<string, string> }
export type MailLang = "en" | "zh";

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const SANS = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',Arial,sans-serif`;
/** The site's light colours (web/app.css), by the class that turns each dark. */
const INK = "#0b0b0b", MUTED = "#6b6b6b", PAPER = "#ffffff";
const DARK = `:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme:dark){.paper{background:#0c0c0c!important}.ink{color:#f3f3f3!important}.muted{color:#9a9a9a!important}.horizon{border-color:#f3f3f3!important}}`;

// ---------------------------------------------------------------- the pieces; they take plain text and escape it

export const heading = (s: string) => `<h1 class="ink" style="margin:0 0 8px;font-size:20px;line-height:28px;font-weight:600;color:${INK}">${esc(s)}</h1>`;
export const para = (s: string) => `<p class="ink" style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${INK}">${esc(s)}</p>`;
export const small = (s: string) => `<p class="muted" style="margin:0 0 16px;font-size:14px;line-height:20px;color:${MUTED}">${esc(s)}</p>`;
const anchor = (label: string, href: string) => `<a class="ink" href="${esc(href)}" style="color:${INK};text-decoration:underline;text-decoration-color:#a3a3a3;text-underline-offset:3px">${esc(label)}</a>`;
export const link = (label: string, href: string) => `<p style="margin:0;padding:12px 0;font-size:16px;line-height:24px">${anchor(label, href)}</p>`;

/** The last lines of a mail that people can turn off: text and links in one small paragraph. */
export const footer = (parts: (string | { label: string; href: string })[]) =>
  `<p class="muted" style="margin:32px 0 0;font-size:14px;line-height:20px;color:${MUTED}">${parts.map((p) => (typeof p === "string" ? esc(p) : anchor(p.label, p.href))).join(" ")}</p>`;

export interface Row { name: string; href?: string; note?: string; figure: string }
/**
 * Rows with one figure each, so a name keeps its room on a phone; everything else about a row goes into its note.
 * `label` says what the figures count: give it to the first table only, the ones below line up under it.
 */
export const table = (title: string, label: string, rows: Row[]) => {
  const num = "padding-left:16px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums";
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;border-collapse:collapse"><tr><th class="ink" scope="col" align="left" style="padding:0 0 4px;text-align:left;font-size:16px;line-height:24px;font-weight:600;color:${INK}">${esc(title)}</th>` +
    `<td class="muted" align="right" style="padding:0 0 4px;${num};font-size:14px;line-height:24px;color:${MUTED}">${esc(label)}</td></tr>` +
    rows.map((r) => `<tr><td class="ink" valign="top" style="padding:6px 0;font-size:16px;line-height:24px;color:${INK}">${r.href ? anchor(r.name, r.href) : esc(r.name)}` +
      `${r.note ? `<br><span class="muted" style="font-size:14px;line-height:20px;color:${MUTED}">${esc(r.note)}</span>` : ""}</td>` +
      `<td class="ink" align="right" valign="top" style="padding:6px 0;${num};font-size:16px;line-height:24px;color:${INK}">${esc(r.figure)}</td></tr>`).join("") + "</table>";
};

/** The frame: the meerkat looking over the horizon, then the pieces. `preview` is the line a mail list shows after the subject. */
export function frame(m: { lang?: MailLang; title: string; preview: string; body: string }): string {
  return `<!doctype html>
<html lang="${m.lang === "zh" ? "zh-Hans" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(m.title)}</title><style>${DARK}</style></head>
<body class="paper" style="margin:0;padding:0;background:${PAPER};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(m.preview)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" class="paper" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAPER}"><tr><td align="left" style="padding:24px 20px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px"><tr>
<td class="horizon" valign="bottom" style="border-bottom:2px solid ${INK};font-family:${SANS};font-size:16px;line-height:24px;font-weight:600"><a class="ink" href="${HOME}" style="color:${INK};text-decoration:none"><img src="${HOME}/icons/mail-mark.png" width="36" height="40" alt="" style="display:inline-block;margin:0 12px 0 8px;border:0;vertical-align:bottom">Nichedawn</a></td>
</tr><tr><td align="left" style="padding-top:28px;font-family:${SANS};overflow-wrap:anywhere">
${m.body}
</td></tr></table>
</td></tr></table>
</body></html>
`;
}

// ---------------------------------------------------------------- the mails

/** The six digits that log a person in. `host` is the address they asked on, the only place to type them. */
export function loginCode(lang: MailLang, digits: string, host: string): Mail {
  const t = lang === "zh"
    ? { subject: `${digits} 是你的 Nichedawn 验证码`, use: `在 ${host} 输入这个验证码登录：`, not: `${LOGIN.codeMinutes} 分钟后失效。不是你要的就不用管，没有它谁也登录不了。` }
    : { subject: `${digits} is your Nichedawn code`, use: `Type this code on ${host} to log in:`, not: `It stops working after ${LOGIN.codeMinutes} minutes. If you did not ask for it, do nothing: nobody can log in without it.` };
  // the digits are spaced by letter-spacing, so what is copied has no spaces in it
  const big = `<p class="ink" style="margin:0 0 16px;font-size:40px;line-height:48px;font-weight:600;letter-spacing:2px;font-variant-numeric:tabular-nums;color:${INK}">${esc(digits)}</p>`;
  return { subject: t.subject, html: frame({ lang, title: t.subject, preview: t.not, body: para(t.use) + big + para(t.not) }), text: `${t.use}\n\n${digits}\n\n${t.not}\n` };
}

/** Something the person who runs the site should look at. */
export function notice(n: { title: string; text: string; action?: { label: string; href: string } }): Mail {
  return {
    subject: n.title,
    html: frame({ title: n.title, preview: n.text, body: heading(n.title) + para(n.text) + (n.action ? link(n.action.label, n.action.href) : "") }),
    text: `${n.title}\n\n${n.text}\n${n.action ? `\n${n.action.label}: ${n.action.href}\n` : ""}`,
  };
}

const form = `${HOME}/app/removal`;

/** A publisher's request has arrived. The link proves the address is theirs. */
export function requestReceived(lang: MailLang, r: { kind: "remove" | "correct"; name: string; days: number; href: string }): Mail {
  const t = lang === "zh"
    ? { title: "请确认你的申请", what: r.kind === "remove" ? `我们收到了申请：把“${r.name}”从 Nichedawn 移除。` : `我们收到了申请：更正“${r.name}”在 Nichedawn 上的条目。`, go: "确认这个邮箱是你的", then: `确认后我们会在 ${r.days} 天内处理，并回信到这个邮箱。`, not: "不是你提交的就不用管，不点链接我们不会当作是你。" }
    : { title: "Please confirm your request", what: r.kind === "remove" ? `We got a request to take “${r.name}” off Nichedawn.` : `We got a request to correct the entry of “${r.name}” on Nichedawn.`, go: "Confirm that this address is yours", then: `After that we handle it within ${r.days} days and write to this address.`, not: "If you did not send it, do nothing: without the link we do not take it as yours." };
  return { subject: `${t.title}: ${r.name}`.slice(0, 150), html: frame({ lang, title: t.title, preview: t.what, body: heading(t.title) + para(t.what) + link(t.go, r.href) + para(t.then) + small(t.not) }), text: `${t.what}\n\n${t.go}: ${r.href}\n\n${t.then}\n\n${t.not}\n` };
}

/** The answer to it, in the administrator's own words. */
export function requestAnswer(lang: MailLang, r: { name: string; text: string }): Mail {
  const subject = (lang === "zh" ? `关于“${r.name}”的申请` : `Your request about “${r.name}”`).slice(0, 150);
  const end = lang === "zh" ? "这个地址收不到回信。要补充的话，请再提交一次" : "This address cannot receive mail. To add something, send the form again";
  return { subject, html: frame({ lang, title: subject, preview: r.text.slice(0, 150), body: r.text.split(/\n+/).map(para).join("") + link(end, form) }), text: `${r.text}\n\n${end}: ${form}\n` };
}

/** What became of an extension sent in for the Wins page, in the administrator's own words. */
export function winAnswer(lang: MailLang, r: { name: string; text: string }): Mail {
  const subject = (lang === "zh" ? `关于你提交的作品“${r.name}”` : `“${r.name}” on the Wins page`).slice(0, 150), page = `${HOME}/app/wins`;
  const end = lang === "zh" ? "打开成果页" : "Open the Wins page";
  return { subject, html: frame({ lang, title: subject, preview: r.text.slice(0, 150), body: r.text.split(/\n+/).map(para).join("") + link(end, page) }), text: `${r.text}\n\n${end}: ${page}\n` };
}

const LINK = /(\[[^\]\n]+\]\(https?:\/\/[^\s()<>]+\)|https?:\/\/(?:(?![<>])[\x21-\x7e])*[\w/=&#%~-]|\*\*[^*\n]+\*\*)/;
/** One line of a letter: [words](address), a bare address and **bold**; the rest is text. */
const inline = (s: string) => s.split(LINK).map((p, i) => {
  if (i % 2 === 0) return esc(p);
  if (p.startsWith("**")) return `<b style="font-weight:600">${esc(p.slice(2, -2))}</b>`;
  const at = p.startsWith("[") ? p.indexOf("](") : -1;
  return at < 0 ? anchor(p, p) : anchor(p.slice(1, at), p.slice(at + 2, -1));
}).join("");
const bare = (s: string) => s.split(LINK).map((p, i) => (i % 2 === 0 ? p : p.startsWith("**") ? p.slice(2, -2) : p.startsWith("[") ? p.replace(/^\[(.+)\]\((.+)\)$/, "$1 ($2)") : p)).join("");

/** What an administrator wrote. {name} in either is the person's name. */
export interface Letter { lang: MailLang; subject: string; body: string }
/** What a person gets of a mail in two languages: their own, English while nobody knows it, and the other one where theirs was not written. */
export function wordsFor(v: Versions, lang: Tongue | null): Letter {
  const own = lang ?? "en", other = own === "en" ? "zh" : "en", is = (l: Tongue) => !!v[l].subject.trim() && !!v[l].body.trim(), l = is(own) || !is(other) ? own : other;
  return { lang: l, ...v[l] };
}
/**
 * A letter to one person (mailing.ts). The body is plain text: an empty line begins a paragraph, "# " a heading and "- " a
 * row of a list, and inline() has the rest. off: the addresses that turn these mails off, one to open and one for the mail
 * program's own button; null for a mail everybody has to get.
 */
export function letter(l: Letter, to: { name: string; email: string }, off: { page: string; press: string } | null): Mail {
  // a name is whatever its owner typed: nothing in it may work as formatting
  const name = to.name.replace(/[\[\]()*<>]|https?:\/\//g, "").replace(/\s+/g, " ").trim() || to.email.split("@")[0], fill = (s: string) => s.replaceAll("{name}", () => name);
  const subject = fill(l.subject).replace(/\s+/g, " ").trim(), body = fill(l.body).replace(/\r\n?/g, "\n").trim();
  const p = `margin:0 0 16px;font-size:16px;line-height:1.6;color:${INK}`;
  const html = body.split(/\n\s*\n/).map((block) => {
    const rows = block.split("\n"), out: string[] = [];
    let text: string[] = [], list: string[] = [];
    const end = () => {
      if (text.length) out.push(`<p class="ink" style="${p}">${text.join("<br>")}</p>`);
      if (list.length) out.push(`<ul class="ink" style="${p};padding-left:20px">${list.map((x) => `<li style="margin:0 0 4px">${x}</li>`).join("")}</ul>`);
      text = []; list = [];
    };
    for (const r of rows) {
      if (r.startsWith("# ")) { end(); out.push(`<h2 class="ink" style="margin:24px 0 8px;font-size:18px;line-height:26px;font-weight:600;color:${INK}">${inline(r.slice(2))}</h2>`); }
      else if (r.startsWith("- ")) { if (text.length) end(); list.push(inline(r.slice(2))); }
      else { if (list.length) end(); text.push(inline(r)); }
    }
    end();
    return out.join("");
  }).join("");
  const t = l.lang === "zh" ? { reply: "这个地址收不到回信。", off: "不再接收这类邮件" } : { reply: "This address cannot receive mail.", off: "Stop mails like this" };
  const foot = footer([t.reply, ...(off ? [{ label: t.off, href: off.page }] : [])]);
  return {
    subject,
    html: frame({ lang: l.lang, title: subject, preview: bare(body).replace(/\s+/g, " ").slice(0, 150), body: html + foot }),
    text: `${body.split("\n").map((r) => bare(r.replace(/^# /, ""))).join("\n")}\n\n${t.reply}${off ? `\n${t.off}: ${off.page}` : ""}\n`,
    ...(off && { headers: { "List-Unsubscribe": `<${off.press}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }),
  };
}

// ---------------------------------------------------------------- sending

/** Who every mail comes from. The domain has to be set up under Email Sending in the Cloudflare account that sends. */
export const FROM = { name: "Nichedawn", address: "mail@nichedawn.com" };

/** The part of the Worker's mail binding used here. */
export interface MailBinding { send(m: Mail & { from: { name: string; email: string }; to: string[] }): Promise<unknown> }

const why = (e: unknown) => [(e as { code?: string })?.code, String((e as Error)?.message ?? e)].filter(Boolean).join(" ").slice(0, 200);

/** Sends a mail from the Worker, through its binding (send_email in wrangler.jsonc). Returns what went wrong, or null when it was taken. */
export async function sendMail(email: MailBinding, to: string[], m: Mail): Promise<string | null> {
  try {
    await email.send({ from: { name: FROM.name, email: FROM.address }, to, subject: m.subject, html: m.html, text: m.text, ...(m.headers && { headers: m.headers }) });
    return null;
  } catch (e) {
    return why(e);
  }
}

/** "a@x.com, b@x.com" as a list. */
export const addresses = (s: string) => s.split(",").map((a) => a.trim()).filter(Boolean);
