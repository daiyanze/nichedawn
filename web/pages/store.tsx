/** /store: the old address of the store's changes, now the tabs of /items. Kept so links already shared still land. */
import itemsPage from "./items";

export default function storePage() {
  // /store had New listings first; the window, order, sorting and filters carry over as they are
  const p = new URLSearchParams(location.search);
  if (!p.has("b")) p.set("b", "new");
  history.replaceState(history.state, "", `/items?${p}${location.hash}`);
  return itemsPage();
}
