/** What stands in a page only while a feature runs (or one of several), and what stands there instead. See lib/stopped.ts. */
import type { Feature } from "../../src/me";
import type { Child } from "../../lean";
import { stopped } from "../lib/stopped";

export const On = ({ f, or = null, children }: { f: Feature | Feature[]; or?: Child; children?: Child }) => <>{[f].flat().every(stopped) ? or : children}</>;
