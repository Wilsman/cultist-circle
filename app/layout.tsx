// app/layout.tsx
import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import "./globals.css";
import CookieConsent from "@/components/cookie-consent";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { CookieConsentProvider } from "@/contexts/cookie-consent-context";
import Script from "next/script";
import { LanguageProvider } from "@/contexts/language-context";
import { StashScanStoreProvider } from "@/hooks/use-stash-scan-store";
import { OnboardingDialog } from "@/components/onboarding/onboarding-dialog";
import { NotesWidget } from "@/components/notes-widget";
import { SupportWidget } from "@/components/support-widget";
import { SiteNav } from "@/components/site-nav";
import { RitualReminderWatcher } from "@/components/ritual-tracker/ritual-reminder-watcher";
import { ItemLookupCommand } from "@/components/item-lookup-command";
import { SettingsCommand } from "@/components/settings-command";
import { getConsentModeBootstrapScript } from "@/lib/cookie-consent";
import { HalloweenCursor } from "@/components/halloween-cursor";
import { HOME_SEO, SITE_NAME, SITE_URL } from "@/lib/seo";

const ADSENSE_SCRIPT_SRC =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4028411901202065";

const geistMono = Geist_Mono({
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0C0C0C",
};

export async function generateMetadata(): Promise<Metadata> {
  return {
    // Base URL ensures relative URLs (canonical, images) resolve correctly
    metadataBase: new URL(SITE_URL),
    title: {
      default: HOME_SEO.title,
      template: `%s | ${SITE_NAME}`,
    },
    description: HOME_SEO.description,
    applicationName: SITE_NAME,
    // No canonical, og:url or share text here: children would inherit them
    // and point at the home page. Each page sets its own via pageMetadata().
    // Share images come from the opengraph-image.tsx files.
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: SITE_NAME,
    },
    twitter: {
      card: "summary_large_image",
      creator: "@wilsman77",
      site: "@wilsman77",
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    // Icons come from app/favicon.ico, app/icon.svg and app/apple-icon.png.
    manifest: "/manifest.json",
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // translate="no" stops browser auto-translate from rewriting React's DOM,
    // which crashed the page. The app has its own translations.
    <html
      lang="en"
      translate="no"
      className="dark antialiased"
      suppressHydrationWarning
    >
      <head>
        <meta name="google" content="notranslate" />
        {/* Sets Google cookie consent before any Google tag runs. */}
        <script
          dangerouslySetInnerHTML={{
            __html: getConsentModeBootstrapScript(),
          }}
        />
      </head>
      <body
        className={`${geistMono.className} min-h-screen bg-background text-foreground antialiased`}
      >
        <Script
          async
          src="https://www.googletagmanager.com/gtag/js?id=G-MDQ1Z37Y5M"
        />
        <Script
          src={ADSENSE_SCRIPT_SRC}
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){ dataLayer.push(arguments); }
            window.gtag = gtag;
            gtag('js', new Date());
            gtag('config', 'G-MDQ1Z37Y5M');
          `}
        </Script>
        <CookieConsentProvider>
          <LanguageProvider>
            <StashScanStoreProvider>
            <main className="relative min-h-screen">
              {/* Background color */}
              <div className="fixed inset-0 -z-10 bg-[#101720]" />

              {/* Global Nav */}
              <SiteNav />

              {/* Content */}
              <div className="relative z-10">{children}</div>

              {/* Cookie consent and notifications */}
              <div className="relative z-50">
                <OnboardingDialog />
                <SupportWidget />
                <NotesWidget />
                <CookieConsent />
                <SonnerToaster />
                <RitualReminderWatcher />
                <ItemLookupCommand />
                <SettingsCommand />
              </div>
              <HalloweenCursor />
            </main>
            </StashScanStoreProvider>
          </LanguageProvider>
        </CookieConsentProvider>
      </body>
    </html>
  );
}
