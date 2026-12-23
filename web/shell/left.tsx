/** Above the page on screen: the welcome after the first login, and what is left of what the page uses. */
import { render } from "../../lean";
import { PageLeft, Welcome } from "../components/uses";

export const startPageLeft = (at: HTMLElement) => { render(at, () => <><Welcome /><PageLeft /></>); };
