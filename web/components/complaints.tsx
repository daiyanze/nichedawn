/** What people complain about, on /item: where to read an extension's bad reviews, and the prompt that sorts them (src/complaints.ts). The site reads and keeps none of them. */
import { complaintsPrompt } from "../../src/complaints";
import { storePage } from "../lib/links";
import { lang } from "../shell/i18n";
import { CopyButton } from "./copy";
import { Help } from "./ui";

export function Complaints({ id, name }: { id: string; name: string }) {
  const url = `${storePage(id)}/reviews`;
  const prompt = complaintsPrompt({ name, url }, lang);
  return (
    <>
      <h2 id="complaints">What people complain about<Help>Nichedawn does not read or keep reviews: the store does not allow it. The prompt asks your own AI for the five most common complaints, which of them a new extension could fix, and what to build first.</Help></h2>
      <div class="card">
        <p class="meta">Open the reviews, select the bad ones and copy them. Then paste the prompt into your AI, with the reviews under it.</p>
        <p class="acts">
          <a class="btn" href={url}>Read bad reviews</a>
          <CopyButton text={() => prompt} label="Copy prompt" said="Prompt copied" />
        </p>
        <details><summary>See the prompt</summary><pre class="mono prompt" translate="no" style="white-space:pre-wrap">{prompt}</pre></details>
      </div>
    </>
  );
}
