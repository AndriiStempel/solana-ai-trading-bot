import { useSyncExternalStore } from "react";
import { toHash, toPath } from "./routes";

const subscribe = (fn: () => void) => {
  addEventListener("hashchange", fn);
  return () => removeEventListener("hashchange", fn);
};
export const usePathname = () => useSyncExternalStore(subscribe, () => toPath(location.hash));
export const useRouter = () => ({ push: (path: string) => void (location.hash = toHash(path)) });
