import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { BootSplash } from "@/components/brand/boot-splash";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Coldprime CRM — Engineered HVAC & Indoor Air Quality Solutions",
  description:
    "Customer Relationship Management for Coldprime Enterprises Corporation — Engineered HVAC & Indoor Air Quality Solutions.",
  applicationName: "Coldprime CRM",
  icons: {
    icon: [
      { url: "/brand/iaq-icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/iaq-icon-64.png", sizes: "64x64", type: "image/png" },
      { url: "/brand/iaq-icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/brand/iaq-icon-32.png",
    apple: "/brand/iaq-icon-180.png",
  },
  appleWebApp: {
    capable: true,
    title: "Coldprime IAQ",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#0176d3",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" as="image" href="/brand/coldprime-logo.png" />
      </head>
      <body>
        <BootSplash />
        <Providers>{children}</Providers>
        <Toaster position="top-right" richColors />
      </body>
    </html>
  );
}
