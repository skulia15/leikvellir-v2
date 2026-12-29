"use client";

import { usePathname } from "next/navigation";

/**
 * `usePathname`, with the home page always "/". When Vercel regenerates the
 * cached home page it renders it as "/index", and layout chosen from that ends
 * up in the HTML, where hydration does not correct class names.
 */
export function useRoutePath(): string | null {
  const pathname = usePathname();
  return pathname === "/index" ? "/" : pathname;
}
