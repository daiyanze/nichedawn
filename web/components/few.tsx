/** The line about an extension with many users and few ratings (src/few.ts): figures only, and always with the ordinary reasons for it. */
import { FEW_WHY, fewSays, type Few } from "../../src/few";

export const FewLine = ({ f }: { f?: Few | null }) => (f ? <p class="meta few"><span>{fewSays(f)}</span><span>{FEW_WHY}</span></p> : null);
