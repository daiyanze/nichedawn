/** Above the page on screen: that real charges are on for an administrator, the welcome after the first login, and what is left of what the page uses. */
import { render } from "../../lean";
import { HeldBar } from "../components/held";
import { PageLeft, Welcome } from "../components/uses";

export const startPageLeft = (at: HTMLElement) => { render(at, () => <><HeldBar /><Welcome /><PageLeft /></>); };
