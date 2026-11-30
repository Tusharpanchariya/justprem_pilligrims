import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/context/LanguageContext";

export const metadata: Metadata = {
  title: "Heart of the Himalayas | Nepal Retreat by JustPrem",
  description: "Join JustPrem in Nepal from 24 April to 5 May 2027 for the Heart of the Himalayas pilgrimage and retreat.",
  keywords: ["JustPrem", "Nepal Retreat", "Heart of the Himalayas", "Himalayan Pilgrimage"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased bg-near-black text-ivory">
        <LanguageProvider>
          {children}
        </LanguageProvider>
      </body>
    </html>
  );
}
