import { useSyncExternalStore } from "react";
import { toPath } from "./routes";

const subscribe = (fn: () => void) => {
  addEventListener("hashchange", fn);
  return () => removeEventListener("hashchange", fn);
};
export const usePathname = () => useSyncExternalStore(subscribe, () => toPath(location.hash));
