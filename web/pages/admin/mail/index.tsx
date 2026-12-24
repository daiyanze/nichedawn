/** /admin/mail: the mails, those being written first, the templates (?tab=templates) and the scheduled mail (?tab=weekly). */
import type { AdminMail, AdminMailing, AdminWeekly, MailTemplate } from "../../../../src/me";
import { Html, setQuery, signal, type PageCtx } from "../../../../lean";
import { subjectOf, TONGUES, written } from "../../../components/compose";
import { WeeklyPart } from "../../../components/weeklymail";
import { ic } from "../../../components/icons";
import { ago } from "../../../lib/when";
import { saved } from "../../../lib/mailing";
import { data, fmt, go, load, show, title } from "../../../lib/site";

const AT = "/api/admin/mail";
/** Only one that needs somebody carries a dot. */
const State = ({ of: m }: { of: AdminMailing }) =>
  m.draft ? <span class="meta">Draft</span>
    : m.wait ? <span class="chipst u-odd"><i></i>{`${fmt(m.wait)} still to send`}</span>
      : m.failed + m.unsure ? <span class="chipst u-odd"><i></i>{`${fmt(m.failed + m.unsure)} not reached`}</span> : <span>Sent out</span>;

export default async function mailPage(ctx: PageCtx) {
  title("Mail");
  await saved();
  data.clear(AT);
  data.clear(`${AT}-weekly`);
  const [page, week] = await Promise.all([load<AdminMail>(AT), load<AdminWeekly>(`${AT}-weekly`)]), asked = ctx.query.get("tab") ?? "";
  const tab = signal(asked === "templates" || asked === "weekly" ? asked : "mails");
  const pick = (t: string) => { tab.value = t; setQuery({ tab: t === "mails" ? "" : t }); };
  const open = (href: string) => (e: Event) => { if (!(e.target as Element).closest("a")) go(href); };

  const Mails = () => (page.mailings.length ? (
    <table class="mltable">
      <thead><tr><th>Subject</th><th class="n">People</th><th>When</th><th>State</th></tr></thead>
      <tbody>{page.mailings.map((m) => {
        const href = `/admin/mail/${m.draft ? "edit" : "sent"}?id=${m.id}`;
        return <tr onClick={open(href)}><td><a href={href}>{subjectOf(m) ? <span translate="no">{subjectOf(m)}</span> : <span class="meta">No subject yet</span>}</a></td><td class="n">{fmt(m.to)}</td><td>{ago(m.at)}</td><td><State of={m} /></td></tr>;
      })}</tbody>
    </table>
  ) : <p class="meta">No mail yet. Begin with an empty one or from a template</p>);

  const Templates = () => (page.templates.length ? (
    <table class="mltable">
      <thead><tr><th>Name</th><th>Subject</th><th>Language</th><th>Changed</th><th></th></tr></thead>
      <tbody>{page.templates.map((t: MailTemplate) => {
        const href = `/admin/mail/template?id=${t.id}`;
        return <tr onClick={open(href)}><td translate="no"><a href={href}>{t.name}</a></td><td translate="no" class="mlcut">{subjectOf(t)}</td><td translate="no">{TONGUES.filter(([l]) => written(t[l])).map(([, name]) => <span class="mltong">{name}</span>)}</td><td>{t.at > 0 && ago(t.at)}</td><td class="n"><a class="btn" href={`/admin/mail/edit?from=${t.id}`} aria-label={`Write with ${t.name}`}>Use</a></td></tr>;
      })}</tbody>
    </table>
  ) : <p class="meta">No template yet</p>);

  show(
    <div class="phead"><h1>Mail</h1>{() => (tab.value === "mails" ? <a class="btn primary" href="/admin/mail/edit"><Html html={ic("plus")} />New mail</a> : tab.value === "weekly" ? null : <a class="btn primary" href="/admin/mail/template"><Html html={ic("plus")} />New template</a>)}</div>,
    <div class="adfind"><span class="adseg" role="group" aria-label="Show">
      <button type="button" aria-pressed={() => String(tab.value === "mails")} onClick={() => pick("mails")}>Mails</button>
      <button type="button" aria-pressed={() => String(tab.value === "templates")} onClick={() => pick("templates")}>Templates</button>
      <button type="button" aria-pressed={() => String(tab.value === "weekly")} onClick={() => pick("weekly")}>Scheduled mail</button>
    </span></div>,
    <div>{() => (tab.value === "weekly" ? <WeeklyPart page={week} /> : <div class="adlist">{tab.value === "mails" ? <Mails /> : <Templates />}</div>)}</div>,
  );
}
