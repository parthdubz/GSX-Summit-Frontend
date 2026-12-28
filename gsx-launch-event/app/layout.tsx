import type { Metadata } from "next";
import { Sora, Geist_Mono } from "next/font/google";
import { BOOT_CSS, BOOT_SCRIPT } from "@/lib/intro/boot";
import "./globals.css";

const sora = Sora({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "GSX Launch Event",
  description: "Interactive radial navigation experience for the GSX launch event (demo content).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: BOOT_CSS }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body suppressHydrationWarning className={`${sora.variable} ${geistMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
