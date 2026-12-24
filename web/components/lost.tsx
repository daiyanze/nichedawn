/** The app's page for an address that names nothing, in place of the page (src/lost.ts has the one outside the app). */
import { Html } from "../../lean";
import { LOST, lostArt } from "../../src/lostart";
import { show, title } from "../lib/site";
import { stopped } from "../lib/stopped";

export function lostPage() {
  title(LOST.title);
  show(
    <div class="lost">
      <Html html={lostArt()} />
      <h1>{LOST.heading}</h1>
      <p>{LOST.lede}</p>
      <p class="lostgo"><a class="btn primary" href="/">{stopped("today") ? "Go to the first page" : "Go to Today"}</a><button type="button" onClick={() => document.getElementById("palbtn")!.click()}>Search</button></p>
    </div>,
  );
}
