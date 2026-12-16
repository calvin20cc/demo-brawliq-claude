import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/app/components/theme/ThemeProvider";
import { TopNav } from "@/app/components/nav/TopNav";
import { AuthControls } from "@/app/components/nav/AuthControls";
import { AuthControlsFallback } from "@/app/components/nav/SignInLink";
import { AccountDeletedToast } from "@/app/components/nav/AccountDeletedToast";
import { AuthErrorToast } from "@/app/components/nav/AuthErrorToast";
import { BottomTabBar, BottomTabBarFallback } from "@/app/components/nav/BottomTabBar";
import { SecondaryNav, SecondaryNavFallback } from "@/app/components/nav/SecondaryNav";
import { AccountCreatedTracker } from "@/app/components/analytics/AccountCreatedTracker";
import { LandingTracker } from "@/app/components/analytics/LandingTracker";
import { AnalyticsGate } from "@/app/components/consent/AnalyticsGate";
import { CookieConsent } from "@/app/components/consent/CookieConsent";
import { SiteFooter } from "@/app/components/layout/SiteFooter";
import { ConsentProvider } from "@/app/lib/consent/useConsent";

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

// `viewportFit: "cover"` lets env(safe-area-inset-*) report the real notch / home-indicator insets
// (without it they resolve to 0 on iOS and the fixed BottomTabBar sits under the home indicator).
export const viewport: Viewport = {
  viewportFit: "cover",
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
          <ConsentProvider>
            <TopNav
              authSlot={
                <Suspense fallback={<AuthControlsFallback />}>
                  <AuthControls />
                </Suspense>
              }
            />
            {/* usePathname() under cacheComponents may need a Suspense boundary on dynamic routes; the
              fallbacks have the same shape as the real nav so nothing shifts. */}
            <Suspense fallback={<SecondaryNavFallback />}>
              <SecondaryNav />
            </Suspense>
            <Suspense fallback={null}>
              <AuthErrorToast />
            </Suspense>
            <Suspense fallback={null}>
              <AccountDeletedToast />
            </Suspense>
            {/* Funnel trackers (Story 5.10) — render nothing; consent-gated inside trackFunnelEvent. */}
            <Suspense fallback={null}>
              <LandingTracker />
            </Suspense>
            <Suspense fallback={null}>
              <AccountCreatedTracker />
            </Suspense>
            {/* Toasts sit above the mobile BottomTabBar (bar height + safe area + 1rem). Sonner
              switches to mobileOffset at 600px and below; between 600 and 1023px the bar is still
              visible, so both are set. From `lg` the bar is gone and globals.css restores sonner's
              default offsets. */}
            <Toaster
              position="bottom-center"
              theme="dark"
              offset={{
                bottom:
                  "calc(var(--bottom-tab-bar-h) + var(--consent-sheet-h) + 1rem + env(safe-area-inset-bottom))",
              }}
              mobileOffset={{
                bottom:
                  "calc(var(--bottom-tab-bar-h) + var(--consent-sheet-h) + 1rem + env(safe-area-inset-bottom))",
              }}
            />
            {/* Bottom padding below lg so the fixed BottomTabBar never covers the last content (the
              bar height is the --bottom-tab-bar-h variable in globals.css; --consent-sheet-h is the
              live height of the CookieConsent sheet while it is visible, 0px otherwise). */}
            <div className="flex-1 flex flex-col pb-[calc(var(--bottom-tab-bar-h)+var(--consent-sheet-h)+env(safe-area-inset-bottom))] lg:pb-[var(--consent-sheet-h)]">
              {children}
              {/* Inside the padded wrapper so the footer always clears the mobile tab bar. */}
              <SiteFooter />
            </div>
            <Suspense fallback={<BottomTabBarFallback />}>
              <BottomTabBar />
            </Suspense>
            {/* Consent (Story 5.7). The sheet is fixed above the tab bar (z-50); AnalyticsGate is the
              only place Vercel Analytics / browser Sentry start, and only after analytics consent.
              Neither reads cookies server-side, so the layout stays static. */}
            <CookieConsent />
            <AnalyticsGate />
          </ConsentProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
