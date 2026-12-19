import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Sign in · Nook",
  description:
    "Sign in or create your Nook account to grow your winter tree and host private Secret Santa exchanges.",
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return children;
}
