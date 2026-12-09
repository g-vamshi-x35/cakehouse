"use client";

import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";
import MenuBrowser from "./MenuBrowser";

/**
 * Reads ?tag= in the browser so the menu page itself can be built ahead of
 * time (and open instantly) instead of being rendered on every visit.
 */
export default function MenuBrowserFromUrl(props: Omit<ComponentProps<typeof MenuBrowser>, "initialTag">) {
  const tag = useSearchParams().get("tag");
  return <MenuBrowser key={tag ?? ""} {...props} initialTag={tag} />;
}
