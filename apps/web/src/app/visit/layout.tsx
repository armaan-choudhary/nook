import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Visit a tree · Nook",
  description:
    "Hang a sealed holiday wish on this winter tree. Messages stay wrapped until reveal day.",
  openGraph: {
    title: "Visit a tree on Nook",
    description:
      "Hang a sealed holiday wish on this winter tree. Messages stay wrapped until reveal day.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Visit a tree on Nook",
    description:
      "Hang a sealed holiday wish on this winter tree. Messages stay wrapped until reveal day.",
  },
};

export default function VisitLayout({ children }: { children: ReactNode }) {
  return children;
}
