/** Whether an extension sells something, as far as its store page says. The developer declares it, so "not declared" is never shown as free. */
export const IAP = { yes: "Offered", no: "Not declared", unknown: "Not known yet" };
export type IapWord = keyof typeof IAP;
export const iapWord = (v: boolean | null | undefined): IapWord => (v === true ? "yes" : v === false ? "no" : "unknown");
export const Iap = ({ v }: { v: IapWord }) => (v === "yes" ? <span>{IAP.yes}</span> : <span class="meta">{IAP[v] ?? ""}</span>);
export const IAP_NOTE = "Taken from the store page, where the developer declares it. Not declared does not mean free: many extensions charge on their own site.";
