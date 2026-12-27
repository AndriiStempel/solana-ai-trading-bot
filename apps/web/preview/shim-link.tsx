import type { AnchorHTMLAttributes } from "react";
import { toHash } from "./routes";

export default function Link({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={toHash(href)} {...rest} />;
}
