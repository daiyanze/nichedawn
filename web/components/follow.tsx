/** The Follow button of a term or an extension page (web/lib/follow.ts keeps the list). */
import { stopped } from "../lib/stopped";
import { Html, toast } from "../../lean";
import { following, toggleFollow, type Followed } from "../lib/follow";
import { ic } from "./icons";

export function FollowButton({ kind, id }: { kind: keyof Followed; id: string }) {
  const on = () => following.value[kind].includes(id);
  const press = () => {
    const was = following.peek()[kind].includes(id), is = toggleFollow(kind, id);
    toast(is ? "Following. See it under Following." : was ? "No longer following" : "You follow 50 already. Stop following one first.");
  };
  return (
    <button type="button" class="btn follow" aria-pressed={() => String(on())} title={() => (on() ? "Stop following" : stopped("feed") ? "Follow it on the Following page" : "Follow it on the Following page and in your feed")} onClick={press}>
      <Html html={ic("star")} /><span>{() => (on() ? "Following" : "Follow")}</span>
    </button>
  );
}
