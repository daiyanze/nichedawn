/** /sponsor: what sponsoring the site is, what each place costs and how it goes. Closed to everybody but administrators until they open it. */
import { SPONSOR } from "../../../src/config";
import { dayWords, dealOf, firstFree, PLACES } from "../../../src/places";
import type { SponsorForm, SponsorPlace } from "../../../src/me";
import { SponsorCard, SponsorLine } from "../../components/sponsor";
import { Bar, filled, PLACE, RailScene, savedWords, TableScene, Was, Where } from "../../components/sponsorform";
import { readForm } from "../../lib/sponsor";
import { BASE, show, title } from "../../lib/site";
import { lang } from "../../shell/i18n";

const APPLY = `${BASE}/sponsor/apply`;
const Price = ({ n, per, was }: { n: number; per: string; was?: number }) => <p class="spoprice">{was && <><Was n={was} /> </>}<b>{`$${n}`}</b> <span>{per}</span></p>;

const Place = ({ p, f }: { p: SponsorPlace; f: SponsorForm }) => {
  const { price, open } = f.prices.places[p];
  return (
    <li>
      <Where of={p} />
      <div><h3>{PLACE[p].name}</h3><p>{PLACE[p].where}</p></div>
      <div class="spocost"><Price n={price} per={`for ${SPONSOR.days} days`} />{open ? <a href={`${APPLY}?place=${p}`}>{`Free from ${dayWords(firstFree(f.taken, [p], f.first), "en", f.today)}`}</a> : <span class="meta">Not for sale at the moment</span>}</div>
    </li>
  );
};

export default async function sponsorPage() {
  const f = await readForm(), { prices } = f, open = PLACES.filter((p) => prices.places[p].open), least = Math.min(...open.map((p) => prices.places[p].price));
  title("Sponsor us");
  const deal = dealOf(prices), w = filled({});
  show(
    <Bar on="about" trial={f.trial}><a class="btn primary" href={APPLY}>Choose a place</a></Bar>,
    <div class="spo">
      <section class="spohero">
        <div>
          <h1><span>Show your product to</span> <span>people who build browser extensions</span></h1>
          <p>Whoever comes to Nichedawn is deciding what to build next. Your product stands where they read the data, in the look of the site. No pop-ups, and nobody is tracked</p>
          <div class="spogo"><a class="btn primary" href={APPLY}>Choose a place and see how it looks</a>{open.length > 0 && <span>{`From $${least} a month, and you pay only once we have said yes`}</span>}</div>
        </div>
        <div class="spowin spopic" role="img" aria-label="The Extensions page with a sponsor at the foot of the sidebar and in the first row of the table"><RailScene><SponsorCard w={w} l={lang} /></RailScene><TableScene rows={5}><SponsorLine w={w} l={lang} /></TableScene></div>
      </section>
      <section>
        <h2>Each place holds one sponsor at a time</h2>
        {f.visits !== null && <p class="spovisits"><b>{f.visits.toLocaleString("en-US")}</b> <span>visits to the site in the last 30 days, as our own statistics count them</span></p>}
        <ul class="spolist">
          {PLACES.map((p) => <Place p={p} f={f} />)}
          {deal && <li><Where of="all" /><div><h3>All three together</h3><p>{savedWords(deal)}</p></div><div class="spocost"><Price n={deal.price} was={deal.was} per={`for ${SPONSOR.days} days`} /><a href={`${APPLY}?place=all`}>{`Free from ${dayWords(firstFree(f.taken, PLACES, f.first), "en", f.today)}`}</a></div></li>}
          {open.length === PLACES.length && <li><Where of="github" /><div><h3>GitHub page</h3><p>In the README of our open code, with your logo, line and link</p></div><div class="spocost"><p class="spoprice"><b>No extra cost</b></p><a href={`${APPLY}?place=all`}>With all three together</a></div></li>}
          <li><Where of="panel" /><div><h3>Chrome extension</h3><p>At the foot of our side panel. It opens once the extension is in the Chrome Web Store</p></div><div class="spocost"><span class="meta">Not open yet</span></div></li>
          <li><Where of="mail" /><div><h3>Weekly mail</h3><p>For people who asked for it, one sponsor in each, after the text</p></div><div class="spocost"><Price n={prices.mail} per="an issue" /><a href={`${APPLY}?place=mail`}>Not open yet, tell me when it is</a></div></li>
        </ul>
      </section>
      <section class="sposteps">
        <h2>How it goes</h2>
        <ol>
          <li><h3>You fill it in</h3><p>Choose the place and the first day, add a logo, a name and one line. You see how it will look as you type, and log in only to send it</p></li>
          <li><h3>{`We answer within ${SPONSOR.answerDays} working days`}</h3><p>{`With a yes comes the link to pay, and the place is kept for you for ${SPONSOR.payDays} days. If something has to change, or it does not fit, we say why`}</p></li>
          <li><h3>It goes up by itself</h3><p>{`You see views and clicks for every day, and can change the text on the way. We ask ${SPONSOR.remindDays} days before the end whether you want to go on`}</p></li>
        </ol>
      </section>
      <section class="spotwo">
        <div><h2>What we promise</h2><ul>
          <li>{`The whole price back within ${SPONSOR.refundDays} days if you are not happy`}</li>
          <li>Days on which we failed to show it are added at the end</li>
          <li>One line in one language is enough, we translate the other</li>
          <li>Never two sponsors in one place</li>
        </ul></div>
        <div><h2>What you should know</h2><ul>
          <li>Every place says that it is a sponsor</li>
          <li>A sponsor changes no call, no score and no order</li>
          <li>On the site, people who pay for Nichedawn see no sponsors and are not counted</li>
          <li>No gambling, no adult content, nothing that sells installs or reviews</li>
        </ul></div>
      </section>
      <section class="spoask2"><h2>Something else in mind?</h2><p><span>Write to</span> <a href={`mailto:${SPONSOR.contact}`} translate="no">{SPONSOR.contact}</a> <span>and tell us about your product and your budget. No form needed</span></p></section>
    </div>,
  );
}
