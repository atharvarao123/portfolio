import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const grotesk = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: ["400"],
});

export const metadata: Metadata = {
  title: "Atharva Rao",
  description: "Firmware & Low-Level Development",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={grotesk.className}>
      <body>{children}</body>
    </html>
  );
}
