import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { StreamProvider } from "@/components/stream-provider";
import { Sidebar } from "@/components/sidebar";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "FinTrust AI", template: "%s · FinTrust AI" },
  description: "Explainable fraud monitoring, financial-access context and business efficiency readiness.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <StreamProvider>
          <div className="md:flex">
            <Suspense fallback={<div className="bg-rail md:h-screen md:w-64" />}>
              <Sidebar />
            </Suspense>
            <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-8">{children}</main>
          </div>
        </StreamProvider>
      </body>
    </html>
  );
}
