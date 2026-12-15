import type { Metadata, Viewport } from "next";
import { Manrope, Noto_Sans_Devanagari, Sora } from "next/font/google";
import "./globals.css";

const sora = Sora({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sora",
});

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope",
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari", "latin"],
  display: "swap",
  variable: "--font-devanagari",
});

export const metadata: Metadata = {
  applicationName: "BolKhata",
  title: "BolKhata — Kirana Voice Khata",
  description:
    "BolKhata is a voice-first Hindi and Hinglish digital khata (credit ledger) for Indian kirana shopkeepers.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#102D24",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${sora.variable} ${manrope.variable} ${notoDevanagari.variable}`}
    >
      <body className="min-h-screen bg-[#F5F3EB] font-sans text-[#18221D] antialiased selection:bg-[#D4EF9C] selection:text-[#102D24]">
        {children}
      </body>
    </html>
  );
}
