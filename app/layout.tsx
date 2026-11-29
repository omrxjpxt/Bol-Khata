import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  applicationName: "BolKhata",
  title: "BolKhata — Kirana Voice Khata",
  description:
    "BolKhata is a voice-first Hindi and Hinglish digital khata (credit ledger) for Indian kirana shopkeepers.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#c2410c",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-orange-200 selection:text-stone-900">
        {children}
      </body>
    </html>
  );
}
