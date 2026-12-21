/** The publisher list the build wrote (/data/devs.json), read once for /devs and /dev. */
import type { Dev } from "../../src/devs";
import { load } from "./site";

export const devs = () => load<Dev[]>("/data/devs.json").catch(() => [] as Dev[]);
