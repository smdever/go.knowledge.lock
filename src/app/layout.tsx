import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Analytics } from "@vercel/analytics/next";
import { isAppMode } from "@/lib/mode";
import "./globals.css";

export const metadata: Metadata = {
  title: "Knowledge Lock | Signed-off truth for teams and AI",
  description:
    "Stakeholders and AI models agree on requirements, policies and decisions. Knowledge Lock locks the agreed version, so teams and AI agents build from it.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {children}
        {/* Cookie-free page counts on knowledge-lock.com (the website and demo) only, never in the product. */}
        {isAppMode() ? null : <Analytics />}
      </body>
    </html>
  );
}
