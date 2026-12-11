// Tools access is deliberately tab-scoped. Only a one-way fingerprint is stored in the bundle.
const TAB_KEY = "landgrab.tools.session";
const fingerprint = (value: string) => {
  let h = 0x811c9dc5;
  for (const char of value.trim().toLowerCase()) h = Math.imul(h ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return h;
};

export function validToolsCode(value: string): boolean {
  return fingerprint(value) === 0x2909d096;
}

export function readToolsUnlock(): boolean {
  try { return sessionStorage.getItem(TAB_KEY) === "1"; } catch { return false; }
}

export function writeToolsUnlock(): void {
  try { sessionStorage.setItem(TAB_KEY, "1"); } catch { /* private browsing can disable storage */ }
}
