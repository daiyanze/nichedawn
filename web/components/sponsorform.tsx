/** What the pages for sponsors and the admin's page share: the bar on top, the fields of what a sponsor says, and pictures of the site with a sponsor in place. */
import { SPONSOR } from "../../src/config";
import { letters, PLACES, wrongWords } from "../../src/places";
import type { SponsorPlace, SponsorWords, Tongue } from "../../src/me";
import { Html, onMount, signal, type Child } from "../../lean";
import { me } from "../lib/me";
import { BASE } from "../lib/site";
import { bindLangButton, lang } from "../shell/i18n";
import { Logo, SponsorCard, SponsorEnd, SponsorLine } from "./sponsor";

export const PLACE: Record<SponsorPlace, { name: string; short: string; where: string }> = {
  table: { name: "First row of the table", short: "Table", where: "The tables on the Extensions page, on computers and phones" },
  rail: { name: "Foot of the sidebar", short: "Sidebar", where: "Every page with data, on computers only" },
  blog: { name: "End of blog posts", short: "Blog", where: "Under the text of every post" },
  github: { name: "GitHub page", short: "GitHub", where: "In the README of our open code, with your logo, line and link" },
};
/** What all three save, in words: the crossed-out price beside them is not read aloud. */
export const savedWords = (d: { was: number; saved: number; percent: number }) => `One by one they are $${d.was}, so you save $${d.saved} (${d.percent}%)`;
/** The price before, crossed out. */
export const Was = ({ n }: { n: number }) => <s class="spowas" aria-hidden="true">{`$${n}`}</s>;
/** Names of places in a row, each its own element so that each is translated. */
export const Places = ({ of }: { of: SponsorPlace[] }) => <span class="spoplaces">{of.map((p) => <span>{PLACE[p].name}</span>)}</span>;

const MARK = () => document.querySelector(".brand .mark")?.outerHTML ?? "";

/** The top of the pages for sponsors, which have no rail. trial: they are still closed to everybody else. */
export const Bar = ({ on, trial, children }: { on: "about" | "apply" | "mine"; trial?: boolean; children?: Child }) => (
  <>
    {trial && <p class="spotrial"><span>Only you and other administrators can open this page</span> <a href={`${BASE}/admin/sponsors?tab=prices`}>Open it to everybody</a></p>}
    <header class="spobar">
      <a class="brand" href="/" translate="no"><Html html={MARK()} />Nichedawn</a>
      <nav aria-label="Sponsors">
        <a href={`${BASE}/sponsor`} aria-current={on === "about" ? "page" : undefined}>Sponsor us</a>
        {() => (on === "mine" || me.value.user ? <a href={`${BASE}/sponsor/mine`} aria-current={on === "mine" ? "page" : undefined}>My sponsorships</a> : null)}
      </nav>
      <div class="dd"><button type="button" class="spolang" ref={(b: HTMLElement) => onMount(() => bindLangButton(b))}></button></div>
      {children}
    </header>
  </>
);

// ---------------------------------------------------------------- the fields

export type Words = SponsorWords;
export const noWords = (): Words => ({ name: "", line: "", zh: "", url: "", logo: "" });
export type Wrong = Partial<Record<"logo" | "name" | "line" | "zh" | "url", string>>;
export const wrongIn = (w: Words): Wrong => ({ ...(w.logo ? {} : { logo: "Add a logo." }), ...wrongWords({ ...w, name: w.name.trim(), line: w.line.trim(), zh: w.zh.trim(), url: w.url.trim() }) });

/** A picture from the reader's disk, made square and small enough to keep, as a data: address. Throws what to say when it is no picture. */
export async function shrink(file: File): Promise<string> {
  const pic = await createImageBitmap(file).catch(() => { throw new Error("That file is not a picture we can read. Use a PNG, JPG or WebP."); });
  const at = document.createElement("canvas"), px = (at.width = at.height = SPONSOR.logoSize), k = px / Math.max(pic.width, pic.height), w = pic.width * k, h = pic.height * k;
  const pen = at.getContext("2d")!;
  pen.imageSmoothingQuality = "high";
  // one that is not square keeps its shape, with nothing around it
  pen.drawImage(pic, (px - w) / 2, (px - h) / 2, w, h);
  // PNG keeps the edges of a logo; a photograph is too big that way
  for (const [type, q] of [["image/png"], ["image/webp", 0.92], ["image/webp", 0.7]] as [string, number?][]) {
    const url = at.toDataURL(type, q);
    if (url.startsWith(`data:${type}`) && (url.length * 3) / 4 < SPONSOR.logoBytes) return url;
  }
  return at.toDataURL("image/jpeg", 0.85);
}

export const Field = ({ id, label, hint, error, count, children }: { id: string; label: string; hint?: string; error: () => string | undefined; count?: () => string; children: Child }) => (
  <div class="spofield">
    <label for={id}><span>{label}</span>{count && <span class="meta" aria-hidden="true" translate="no">{count}</span>}</label>
    {children}
    {() => { const e = error(); return e ? <p class="ferr" id={`${id}-e`} role="alert">{e}</p> : null; }}
    {hint && <p class="meta">{hint}</p>}
  </div>
);

/** Logo, name, line and link. `now` holds them, `wrong` what is wrong with each once that is worth saying. */
export function WordFields({ now, wrong, set }: { now: Words; wrong: () => Wrong; set: (part: Partial<Words>) => void }) {
  const live = signal({ ...now }), logoError = signal<string | null>(null), put = (part: Partial<Words>) => { live.value = { ...live.peek(), ...part }; set(part); };
  const bad = (k: keyof Wrong) => ({ "aria-invalid": () => (wrong()[k] ? "true" : undefined), "aria-describedby": () => (wrong()[k] ? `spo${k}-e` : undefined) });
  const typed = (k: "name" | "line" | "zh" | "url") => (e: Event) => put({ [k]: (e.target as HTMLInputElement).value });
  const left = (k: "name" | "line" | "zh", of: number) => () => `${letters(live.value[k].trim())} / ${of}`;
  const pick = async (e: Event) => {
    const at = e.target as HTMLInputElement, file = at.files?.[0];
    if (!file) return;
    logoError.value = null;
    try { put({ logo: await shrink(file) }); } catch (x) { logoError.value = (x as Error).message; }
    at.value = "";
  };
  const file = <input id="spologo" type="file" accept="image/png,image/jpeg,image/webp" class="spofile" onChange={pick} {...bad("logo")} /> as HTMLInputElement;
  const En = () => (
    <Field id="spoline" label="In one line, in English" error={() => wrong().line} count={left("line", SPONSOR.line)}><input id="spoline" value={now.line} maxlength={SPONSOR.line} autocomplete="off" onInput={typed("line")} {...bad("line")} /></Field>
  );
  const Zh = () => (
    <Field id="spozh" label="In one line, in Chinese" error={() => wrong().zh} count={left("zh", SPONSOR.line)}><input id="spozh" value={now.zh} maxlength={SPONSOR.line} autocomplete="off" onInput={typed("zh")} {...bad("zh")} /></Field>
  );
  return (
    <>
      <Field id="spologo" label="Logo" error={() => logoError.value ?? wrong().logo} hint="A square PNG, JPG or WebP. We make it the right size">
        <div class="spologoset">{() => <Logo w={live.value} px={44} />}<label class="btn" for="spologo">{() => (live.value.logo ? "Choose another" : "Choose a picture")}</label>{file}</div>
      </Field>
      <Field id="sponame" label="Name of the product" error={() => wrong().name} count={left("name", SPONSOR.name)}><input id="sponame" value={now.name} maxlength={SPONSOR.name} autocomplete="off" onInput={typed("name")} {...bad("name")} /></Field>
      {lang === "zh" ? <><Zh /><En /></> : <><En /><Zh /></>}
      <p class="meta spohint">One of the two is enough: we translate the other, and you see it before it goes up. Saying what it does works better than saying how good it is</p>
      <Field id="spourl" label="Where a click leads" error={() => wrong().url} hint="You can add your own tracking parameters"><input id="spourl" type="url" inputmode="url" value={now.url} maxlength={SPONSOR.url} placeholder="https://" autocomplete="url" onInput={typed("url")} {...bad("url")} /></Field>
    </>
  );
}

// ---------------------------------------------------------------- the site with a sponsor in it

/** Stands in for what is not filled in yet. */
const EMPTY: Record<Tongue, { name: string; line: string }> = { en: { name: "Your product", line: "What it does, in one line" }, zh: { name: "你的产品", line: "一句话说它能做什么" } };
export const filled = (w: Partial<Words>, l: Tongue = lang): Words => ({ name: w.name?.trim() || EMPTY[l].name, line: w.line?.trim() || w.zh?.trim() || EMPTY[l].line, zh: w.zh?.trim() || w.line?.trim() || EMPTY[l].line, url: "", logo: w.logo ?? "" });

/** Made up, and gray: nobody's extension stands next to a sponsor's name. */
const ROWS = [62, 44, 71, 53, 38];
export const TableScene = ({ children, rows = 4 }: { children: Child; rows?: number }) => (
  <div class="spopan"><b>Extensions</b><div class="spoth"><span>Extension</span><span>Users</span></div><div class="sporow">{children}</div>
    {ROWS.slice(0, rows).map((n) => <div class="spogray" aria-hidden="true"><i></i><i style={`width:${n}%`}></i><i></i></div>)}
  </div>
);
export const RailScene = ({ children }: { children: Child }) => (
  <div class="sporail"><span class="brand" translate="no"><Html html={MARK()} />Nichedawn</span>{["Today", "Explore", "This week", "Extensions"].map((x) => <span class={x === "Extensions" ? "on" : ""}>{x}</span>)}<div>{children}</div></div>
);
const BlogScene = ({ children }: { children: Child }) => (
  <div class="spopan spopost">{[88, 96, 91, 60].map((n) => <i aria-hidden="true" style={`width:${n}%`}></i>)}<p class="meta">The post ends here, and you come next</p>{children}</div>
);
const MailScene = ({ w, l }: { w: Words; l: Tongue }) => (
  <div class="spopan spopost"><Html html={MARK()} />{[80, 94, 72].map((n) => <i aria-hidden="true" style={`width:${n}%`}></i>)}<div class="spomail" translate="no"><small>{l === "zh" ? "赞助" : "Sponsor"}</small><p><b>{w.name}</b> {l === "zh" ? w.zh : w.line}</p></div></div>
);

/** As the picture for the README is drawn (sponsors.ts). It is in English for everybody. */
const GithubScene = ({ w }: { w: Words }) => (
  <div class="spopan spopost">{[34, 90, 82].map((n) => <i aria-hidden="true" style={`width:${n}%`}></i>)}<div class="spogit" translate="no"><Logo w={w} px={36} /><p><b>{w.name}</b><span>{w.line}</span></p><small>Sponsor</small></div></div>
);

/** How it will look, place by place. `words` is read again on every change. */
export const Preview = ({ words, tab, pick, tabs, mail = false, l = () => lang }: { words: () => Partial<Words>; tab: () => SponsorPlace | "mail"; pick: (t: SponsorPlace | "mail") => void; tabs?: SponsorPlace[]; mail?: boolean; l?: () => Tongue }) => {
  const w = () => filled(words(), l()), all: (SponsorPlace | "mail")[] = [...(tabs ?? PLACES), ...(mail ? ["mail" as const] : [])];
  return (
    <div class="spowin">
      {all.length > 1 && <div class="spotabs" role="group" aria-label="Which place to look at">{all.map((t) => <button type="button" aria-pressed={() => String(tab() === t)} onClick={() => pick(t)}>{t === "mail" ? "Mail" : PLACE[t].short}</button>)}</div>}
      {() => {
        const t = tab();
        return t === "table" ? <TableScene>{() => <SponsorLine w={w()} l={l()} />}</TableScene>
          : t === "rail" ? <RailScene>{() => <SponsorCard w={w()} l={l()} />}</RailScene>
          : t === "blog" ? <BlogScene>{() => <SponsorEnd w={w()} l={l()} />}</BlogScene>
          : t === "github" ? <>{() => <GithubScene w={filled(words(), "en")} />}</>
          : <>{() => <MailScene w={w()} l={l()} />}</>;
      }}
    </div>
  );
};

/** Small pictures of where each place is, for the list on the first page. */
const g = (x: number, y: number, w: number, h = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5"/>`, hot = (x: number, y: number, w: number, h: number) => `<rect class="on" x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`;
const WHERE: Record<SponsorPlace | "all" | "panel" | "mail", string> = {
  table: g(10, 10, 30, 4) + hot(10, 20, 84, 10) + g(10, 37, 84) + g(10, 46, 84) + g(10, 55, 84),
  rail: `<path d="M34 0V68"/>` + g(8, 10, 18) + g(8, 18, 18) + g(8, 26, 18) + hot(6, 46, 23, 15) + [12, 22, 32, 42, 52].map((y) => g(44, y, 50)).join(""),
  blog: g(26, 9, 40, 4) + [19, 26, 33, 40].map((y) => g(26, y, 52)).join("") + hot(26, 49, 52, 11),
  all: `<path d="M34 0V68"/>` + g(8, 10, 18) + g(8, 18, 18) + g(8, 26, 18) + hot(6, 46, 23, 15) + g(44, 10, 24, 4) + hot(44, 20, 50, 10) + [37, 46, 55].map((y) => g(44, y, 50)).join(""),
  github: `<path d="M1 17H103"/>` + g(8, 7, 14, 4) + g(26, 7, 14, 4) + g(16, 25, 34, 4) + g(16, 34, 72) + hot(16, 42, 72, 10) + g(16, 58, 60),
  panel: `<path d="M66 0V68"/>` + [12, 22, 32, 42, 52].map((y) => g(10, y, 46)).join("") + g(73, 10, 22, 4) + g(73, 20, 22) + g(73, 28, 22) + hot(72, 48, 25, 13),
  mail: `<path d="M1 8l51 24L103 8"/>` + g(32, 38, 40) + hot(32, 47, 40, 11),
};
export const Where = ({ of }: { of: keyof typeof WHERE }) => <Html html={`<svg class="spowhere" viewBox="0 0 104 68" width="104" height="68" aria-hidden="true"><rect class="bg" x=".5" y=".5" width="103" height="67" rx="7"/>${WHERE[of]}</svg>`} />;
