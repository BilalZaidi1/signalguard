import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted (SIL OFL 1.1, see app/fonts/OFL.txt) so builds never depend on Google Fonts.
const urbanist = localFont({
  src: "./fonts/Urbanist-latin-variable.woff2",
  weight: "100 900",
  variable: "--font-urbanist",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/JetBrainsMono-latin-variable.woff2",
  weight: "100 800",
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SignalGuard — Conversion Tag, Ad Pixel & Consent Leak Monitor",
  description:
    "Test GA4, Meta Pixel, Google Ads, and TikTok across Pre-Consent, Reject All, and Accept All in 20 seconds. Zero code install.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${urbanist.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-canvas font-sans text-ink-primary antialiased">
        {children}
      </body>
    </html>
  );
}
