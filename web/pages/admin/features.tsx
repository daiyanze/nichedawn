/** /admin/features: the main switch of each feature (src/switches.ts), and where the rest of its settings are. Nothing changes before Save. */
import type { AdminLimits, Feature } from "../../../src/me";
import { FEATURES } from "../../../src/features";
import { action, computed, signal } from "../../../lean";
import { Gone } from "../../components/gone";
import { FEATURE } from "../../lib/features";
import { ago } from "../../lib/when";
import { BASE, data, load, send, show, title } from "../../lib/site";

/** What a feature is, where its name does not say it. */
const WHAT: Partial<Record<Feature, string>> = {
  today: "The first page", check: "Judging one term now, also from MCP", term: "The full page of a term. The summary needs no login", terms: "Explore and Compare",
  extension: "The full page of an extension. The summary needs no login", compare: "Up to 5 extensions side by side", lists: "All extensions, new, gone and rising", reports: "Days, this week and scan log",
  download: "A data file opened from a link", mcp: "Calls by AI apps", sites: "The extensions made for a website", here: "The website a person is on, each time its icon is pressed", beside: "The extension whose store page is open, beside it", listing: "A manifest against the rules of the store, and an extension or draft beside the biggest of its term", names: "Who already has a name, and whose brand is in it",
};
/** The features with settings of their own, beside the switch and the number of uses. */
const OWN: Partial<Record<Feature, [text: string, to: string][]>> = {
  ports: [["Set the conditions", "/admin/ports"]], sites: [["Set the conditions", "/admin/sites"]], names: [["Set the conditions", "/admin/names"]], listing: [["Set the conditions", "/admin/listing"]], weekly: [["Set the sender and times", "/admin/mail?tab=weekly"]],
  term: [["Set when ratings are few", "/admin/few"]], extension: [["Set when ratings are few", "/admin/few"], ["Set how often extensions are read", "/admin/reread"]],
  mine: [["Set how many it holds", "/admin/limits"], ["Set what counts as a lookalike", "/admin/alike"]],
};

export default async function featureSwitches() {
  title("Feature switches");
  const page = signal(await load<AdminLimits>("/api/admin/limits")), saved = () => page.value.rules.off ?? [];
  const off = signal<Feature[]>([...(page.peek().rules.off ?? [])]), sure = signal(false);
  const stops = computed(() => off.value.filter((f) => !saved().includes(f))), starts = computed(() => saved().filter((f) => !off.value.includes(f)));
  const changed = () => stops.value.length + starts.value.length > 0;
  const save = action(() => send<AdminLimits>("/api/admin/switches", { off: off.peek() }), { done: (p) => { data.clear(); page.value = p; off.value = [...(p.rules.off ?? [])]; sure.value = false; } });
  /** Three times Closed is the same as stopped (rules.ts, isOff). */
  const shut = (f: Feature) => { const { on, features } = page.value.rules, x = features[f]; return on && x.visitor === 0 && x.member === 0 && x.pro === 0; };
  const stopped = (f: Feature) => off.value.includes(f), gone = () => FEATURES.filter((f) => stopped(f) || shut(f));
  const turn = (f: Feature, on: boolean) => { sure.value = false; save.clear(); off.value = FEATURES.filter((x) => (x === f ? !on : off.peek().includes(x))); };
  const names = (of: Feature[]) => of.map((f) => <b>{FEATURE[f]}</b>);

  const Row = ({ f }: { f: Feature }) => {
    const own = OWN[f];
    return (
      <>
        <tr class={() => ({ adoff: stopped(f) || shut(f) })}>
          <td><b>{FEATURE[f]}</b>{WHAT[f] && <span class="meta">{WHAT[f]}</span>}{own?.map(([text, to]) => <span class="meta"><a href={BASE + to}>{text}</a></span>)}</td>
          <td><label class="adsw"><input type="checkbox" role="switch" aria-label={FEATURE[f]} checked={() => !stopped(f)} onChange={(e: Event) => turn(f, (e.target as HTMLInputElement).checked)} /><span>{() => (stopped(f) ? "Stopped" : "Running")}</span></label></td>
        </tr>
        {() => !stopped(f) && shut(f) && <tr class="adgone"><td colspan="2"><a href={`${BASE}/admin/limits`}>Closed to everybody, so it counts as stopped</a></td></tr>}
        {() => (stopped(f) || shut(f)) && <Gone f={f} off={gone()} cols={2} />}
      </>
    );
  };

  show(
    <div class="phead"><h1>Feature switches</h1><span class="meta">{() => (page.value.at ? `Saved ${ago(page.value.at)}` : "Not saved yet: these are first guesses")}</span></div>,
    <p class="adlimnote">{() => `${FEATURES.length - gone().length} of ${FEATURES.length} features run`}</p>,
    <div class="adlist adports"><table class="adlimits adprices adfeats"><thead><tr><th>Feature</th><th>State</th></tr></thead><tbody>{FEATURES.map((f) => <Row f={f} />)}</tbody></table></div>,
    <div class="adlimbar">
      {() => (sure.value
        ? <>{stops.value.length > 0 && <span class="adnames"><span>Will be stopped</span>{names(stops.value)}</span>}
          {starts.value.length > 0 && <span class="adnames"><span>Will be started</span>{names(starts.value)}</span>}
          <span>This holds for everybody at once. Save it?</span><button type="button" class="primary" disabled={() => save.busy.value} onClick={() => save.run()}>Yes, save</button><button type="button" onClick={() => { sure.value = false; }}>Cancel</button></>
        : <><button type="button" class="primary" disabled={() => !changed()} onClick={() => { sure.value = true; }}>Save</button>
          {changed() && <button type="button" onClick={() => { save.clear(); off.value = [...(page.peek().rules.off ?? [])]; }}>Undo the changes</button>}</>)}
      {() => save.error.value && <p class="ferr" role="alert">{save.error.value}</p>}
    </div>,
    <ul class="adlimfoot meta">
      <li>A stopped feature is gone for everybody, administrators too, also while uses are only counted. Its numbers are kept for when it runs again</li>
      <li>The menu, the search, the home page, the manual, the price page and the site map leave a stopped feature out. Elsewhere its links become plain words</li>
      <li>{`A saved change holds everywhere within ${page.peek().seconds} seconds`}</li>
    </ul>,
  );
}
