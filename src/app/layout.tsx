import type { Metadata, Viewport } from "next";
import PublicAnalytics from "@/components/layout/PublicAnalytics";
import "./globals.css";
import Providers from "../components/ui/ThemeProvider";
import ToastProvider from "../components/realtime/ToastProvider";
import { LiveTicker } from "../components/realtime/LiveTicker";
import { LiveDataRefresher } from "../components/realtime/LiveDataRefresher";
import Header from "../components/layout/Header";
import BottomNav from "../components/layout/BottomNav";
import MonetizationBanner from "../components/layout/MonetizationBanner";
import ServiceWorkerRegister from "../components/pwa/ServiceWorkerRegister";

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
        <PublicAnalytics />
        <Providers>
          <ToastProvider>
            <LiveDataRefresher />
            <Header />
            <LiveTicker />
            <main className="max-w-5xl mx-auto px-4 sm:px-5 pt-5 pb-40 md:pb-24">{children}</main>
            <MonetizationBanner />
            <BottomNav />
          </ToastProvider>
        </Providers>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
