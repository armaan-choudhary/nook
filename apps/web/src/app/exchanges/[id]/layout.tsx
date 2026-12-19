import type { ReactNode } from "react";

// Export a single public shell. No membership IDs or data enter the build.
export function generateStaticParams() {
  return process.env.NOOK_STATIC_EXPORT === "1" ? [{ id: "shell" }] : [];
}

export default function ExchangeLayout({ children }: { children: ReactNode }) {
  return children;
}
