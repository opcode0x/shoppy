import type { CSSProperties } from "react";
import { designTokens } from "@shoppy/shared/design";
import type { Metadata } from "next";
import { Providers } from "@/shared/providers/query-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Shoppy · Shopping lists",
    template: "%s · Shoppy",
  },
  description:
    "Your shopping lists, together. Plan, share, and shop with Shoppy.",
  icons: { icon: "/icon.png", apple: "/icon.png" },
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      style={
        Object.fromEntries(
          Object.entries(designTokens.light).map(([key, value]) => [
            `--shoppy-${key}`,
            value,
          ]),
        ) as CSSProperties
      }
    >
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
