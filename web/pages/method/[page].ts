/** /method/<page>: one page of the guide, from docs/guide/<lang>/*.md (web/components/docs.ts). */
import type { PageCtx } from "../../../lean";
import { docPage, docReads } from "../../components/docs";

export const reads = () => docReads();

export default function methodPage({ params }: PageCtx) {
  return docPage(params.page);
}
