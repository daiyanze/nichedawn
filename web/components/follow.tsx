/** The Follow button of a term or an extension page (web/lib/follow.ts keeps the list). */
import { Html } from "../../lean";
import { ic } from "./icons";
import { isFollowed, toggleFollow, type Followed } from "../lib/follow";
import { toast } from "../../lean";

export function FollowButton({ kind, id }: { kind: keyof Followed; id: string }) {
  const b = <button type="button" class="btn follow" aria-pressed="false"><Html html={ic("star")} /><span></span></button> as HTMLButtonElement;
  const draw = () => {
    const on = isFollowed(kind, id);
    b.setAttribute("aria-pressed", String(on));
    b.querySelector("span")!.textContent = on ? "Following" : "Follow";
    b.title = on ? "Stop following" : "Follow it on the Following page and in your feed";
  };
  b.addEventListener("click", () => {
    const was = isFollowed(kind, id);
    const on = toggleFollow(kind, id);
    if (!was && !on) toast("You follow 50 already. Stop following one first.");
    else toast(on ? "Following. See it under Following." : "No longer following");
    draw();
  });
  draw();
  return b;
}
