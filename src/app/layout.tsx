import type { Metadata, Viewport } from "next";
import Script from "next/script";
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
  const gaMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="relative min-h-screen bg-fenrix-charcoal text-zinc-100 antialiased">
        {gaMeasurementId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${gaMeasurementId}');
              `}
            </Script>
          </>
        )}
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
