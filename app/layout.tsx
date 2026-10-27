import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/app/components/theme/ThemeProvider";
import { TopNav } from "@/app/components/nav/TopNav";
import { AuthControls } from "@/app/components/nav/AuthControls";
import { AuthControlsFallback } from "@/app/components/nav/SignInLink";
import { AuthErrorToast } from "@/app/components/nav/AuthErrorToast";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

// Newsreader is a variable serif — omit `weight` so the full range is available;
// include italic for editorial prose (e.g. PredictionWhy in later stories).
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "BrawlIQ",
  description: "Fighter stats, fight breakdowns, and calibrated predictions.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="bg-bg text-text font-sans min-h-full flex flex-col">
        <ThemeProvider>
          <TopNav
            authSlot={
              <Suspense fallback={<AuthControlsFallback />}>
                <AuthControls />
              </Suspense>
            }
          />
          <Suspense fallback={null}>
            <AuthErrorToast />
          </Suspense>
          <Toaster position="bottom-center" theme="dark" />
          <div className="flex-1 flex flex-col">{children}</div>
        </ThemeProvider>
      </body>
    </html>
  );
}
