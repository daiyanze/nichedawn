/** How often extensions are read again, for the texts that say so: it comes with who is using the site (/api/me). */
import { REFRESH } from "../../src/config";
import { me } from "./me";

export const reread = () => me.peek().reread ?? REFRESH.first;
