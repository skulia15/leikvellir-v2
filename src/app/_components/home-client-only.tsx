"use client";

import dynamic from "next/dynamic";
import { HomeSkeleton } from "./home-skeleton";

/**
 * The home page rendered in the browser only, for a prerender whose data
 * prefetch failed (the Cloudflare Workers build cannot reach the database).
 * ISR replaces it with the fully server-rendered page on the next regeneration.
 */
const HomeClient = dynamic(() => import("./home-client"), {
  ssr: false,
  loading: () => <HomeSkeleton />,
});

export default function HomeClientOnly() {
  return <HomeClient />;
}
