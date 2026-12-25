/** The host in what somebody typed: an address, a host, or a match pattern. null: there is none, as in "linkedin". */
export function hostIn(typed: string): string | null {
  const s = typed.trim().toLowerCase().replace(/^[a-z*]+:\/\//, "").replace(/^[^/@]*@/, "").replace(/[/?#:].*$/, "").replace(/^(\*\.)?(www\.)?/, "").replace(/\.$/, "");
  return s.length <= 253 && /^[\p{L}\p{N}_-]+(\.[\p{L}\p{N}_-]+)+$/u.test(s) ? s : null;
}
