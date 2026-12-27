import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Caveat, Press_Start_2P } from "next/font/google";
import { preload } from "react-dom";
import { ApiProvider } from "@/api/ApiProvider";
import { AuthProvider } from "@/auth/AuthContext";
import { DevDrawer } from "@/components/DevDrawer";
import { getMessages } from "@/i18n/messages";
import "@/styles/tokens.css";
import "@/styles/global.css";
import "@/styles/pixel-ui.css";

const handwriting = Caveat({ subsets: ["latin"], weight: "600", variable: "--font-letter", preload: false });

const pressStart = Press_Start_2P({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-pixel-face",
  display: "swap",
});

const messages = getMessages("en");

const deploymentDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const webOrigin = process.env.NOOK_WEB_ORIGIN || (deploymentDomain && `https://${deploymentDomain}`);

export const metadata: Metadata = {
  metadataBase: webOrigin ? new URL(webOrigin) : undefined,
  title: messages.app.name,
  description: messages.app.tagline,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  preload("/art/nook-ui/double/panels/letter.png", { as: "image" });
  preload("/art/nook-ui/compact/actions/close.png", { as: "image" });
  return (
    <html lang="en" className={pressStart.variable + " " + handwriting.variable}>
      <body>
        <AuthProvider>
          <ApiProvider>
            {children}
            <DevDrawer />
          </ApiProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
