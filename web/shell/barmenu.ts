/**
 * The menu button of the top bar on the pages outside the app (the landing page, the blog and the pages that take
 * their bar from it). In a narrow window the bar has no room for its links, so the button opens them as a list
 * under the bar. It closes on a second press, Escape, a press anywhere else, or a link of the list.
 */
export function bindBarMenu(btn: HTMLElement | null): void {
  const bar = btn?.closest<HTMLElement>(".lptop");
  if (!btn || !bar) return;
  const set = (open: boolean) => { bar.classList.toggle("open", open); btn.setAttribute("aria-expanded", String(open)); };
  btn.addEventListener("click", () => set(!bar.classList.contains("open")));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && bar.classList.contains("open")) { set(false); btn.focus(); } });
  document.addEventListener("click", (e) => {
    const t = e.target as Element;
    if (!bar.classList.contains("open") || btn.contains(t)) return;
    if (!bar.contains(t) || t.closest(".lpnav a")) set(false);
  });
}
