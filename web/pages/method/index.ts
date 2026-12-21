/** /method: the first page of the guide, or the page an old /method#section link meant (web/components/docs.ts). */
import { docPage, docReads } from "../../components/docs";

export const reads = () => docReads();

export default function methodIndex() {
  return docPage();
}
