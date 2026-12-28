/** True once per browser tab, so a reload does not count as a new visit. */
export function newVisit(): boolean {
  try {
    if (sessionStorage.getItem("tradbot-visit")) return false;
    sessionStorage.setItem("tradbot-visit", "1");
  } catch {
    /* Storage is off, so nothing was saved either. */
  }
  return true;
}
