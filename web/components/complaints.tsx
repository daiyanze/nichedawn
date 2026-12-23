/**
 * What people complain about, on /item: where to read an extension's bad reviews, in the Chrome store and for its Firefox
 * version, and the prompt that sorts them (src/complaints.ts). The site reads and keeps no review of either.
 */
import { complaintsPrompt } from "../../src/complaints";
import { firefoxReviews, storeUrl } from "../../src/stores";
import type { ratingFall } from "../../src/signals";
import type { Twin } from "../../src/twin";
import { signal } from "../../lean";
import { storePage } from "../lib/links";
import { fmt, q, request } from "../lib/site";
import { lang } from "../shell/i18n";
import { CopyButton } from "./copy";
import { Chip, Help, plural } from "./ui";

const loadTwin = async (id: string): Promise<Twin | null> => {
  try {
    const r = await request(`/api/firefox?id=${q(id)}`);
    return r.ok ? ((await r.json()) as { firefox?: Twin | null }).firefox ?? null : null;
  } catch {
    return null;
  }
};

/** The Firefox version's low ratings: how many, out of how many, and Mozilla's pages with them. */
const Firefox = ({ f }: { f: Twin }) => {
  const Stars = ({ n, stars }: { n: number; stars: number }) => (n ? <a href={firefoxReviews(f.slug, stars)}>{`${fmt(n)} with ${stars} ${plural(stars, "star")}`}</a> : null);
  return (
    <p class="tsteps">
      <span class="lab" translate="no">Firefox</span>
      <a href={storeUrl("firefox", f.slug)} translate="no">{f.name}</a>
      {f.low
        ? <><span>{`${fmt(f.ratings ?? 0)} ${plural(f.ratings ?? 0, "rating")}`}</span><Stars n={f.low.one} stars={1} /><Stars n={f.low.two} stars={2} /></>
        : <a href={firefoxReviews(f.slug, 1)}>Reviews with 1 star</a>}
      <span class="meta">from Mozilla's add-ons site</span>
    </p>
  );
};

export function Complaints({ id, name, rated, fall }: { id: string; name: string; rated: boolean; fall: ReturnType<typeof ratingFall> }) {
  const url = `${storePage(id)}/reviews`;
  const twin = signal<Twin | null>(null);
  void loadTwin(id).then((f) => { if (f?.ratings) twin.value = f; });
  const prompt = () => complaintsPrompt({ name, urls: [...(rated ? [url] : []), ...(twin.value ? [`${storeUrl("firefox", twin.value.slug)}reviews/`] : [])] }, lang);
  const Block = () => (
    <>
      <h2 id="complaints">What people complain about<Help>Nichedawn does not copy reviews: the Chrome store does not allow reading them by machine, and on Firefox they belong to the people who wrote them. The prompt asks your own AI for the five most common complaints, which of them a new extension could fix, and what to build first. The Firefox version is shown only when its name and its website or publisher are the same.</Help></h2>
      <div class="card">
        {fall && <p class="tsteps"><Chip cls="s-suspected-spam" label="Falling rating" /><span>{`From ${fall.from.rating.toFixed(1)} to ${fall.to.rating.toFixed(1)} between ${fall.from.day} and ${fall.to.day}`}</span><span class="meta">Start with the reviews since then</span></p>}
        <p class="meta">Open the reviews, select the bad ones and copy them. Then paste the prompt into your AI, with the reviews under it.</p>
        <p class="acts">
          {rated ? <a class="btn" href={url}>Read bad reviews</a> : null}
          <CopyButton text={prompt} label="Copy prompt" said="Prompt copied" />
        </p>
        {() => twin.value && <Firefox f={twin.value} />}
        <details><summary>See the prompt</summary><pre class="mono prompt" translate="no" style="white-space:pre-wrap">{prompt}</pre></details>
      </div>
    </>
  );
  // without a rating on Chrome there is something to read only once the Firefox version is found
  return rated ? <Block /> : <>{() => twin.value && <Block />}</>;
}
