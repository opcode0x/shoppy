import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Shoppy · A little more organized",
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
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
