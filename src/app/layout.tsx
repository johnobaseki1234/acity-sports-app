import type { Metadata, Viewport } from "next";
import SiteFrame from "@/components/layout/SiteFrame";
import "./globals.css";
import Providers from "../components/ui/ThemeProvider";
import MonetizationBanner from "../components/layout/MonetizationBanner";

export const metadata: Metadata = {
  title: {
    default: "Fenrix Sports",
    template: "%s | Fenrix Sports",
  },
  description: "The Collegiate Sports Operating Ecosystem — live scores, fixtures and standings.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Fenrix Sports",
  },
  icons: {
    icon: "/icon-192x192.png",
    apple: "/icon-192x192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0D0E10",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="relative min-h-screen bg-fenrix-charcoal text-zinc-100 antialiased">
        <Providers>
          <SiteFrame banner={<MonetizationBanner />}>{children}</SiteFrame>
        </Providers>
      </body>
    </html>
  );
}
