"use client";

import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/language-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft } from "lucide-react";

export default function PrivacyPolicy() {
  const { t } = useLanguage();
  const router = useRouter();

  function handleBack() {
    if (window.history.length > 2) {
      router.back();
    } else {
      router.push("/");
    }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-my_bg_image bg-no-repeat bg-cover text-gray-100 p-4 overflow-auto">
      <Card className="bg-gray-800 border-gray-700 text-secondary shadow-lg max-h-fit overflow-auto py-8 px-6 relative w-full max-w-2xl mx-auto bg-opacity-50">
        <CardHeader className="relative">
          <button
            className="absolute top-0 left-0 p-2 text-white"
            onClick={handleBack}
          >
            <ArrowLeft className="h-6 w-6" />
          </button>
          <CardTitle className="text-3xl sm:text-4xl lg:text-5xl text-center text-red-500">
            {t("Privacy Policy")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto space-y-6">
          <div className="space-y-4">
            <div className="p-3 bg-gray-800/90 rounded-lg shadow-md">
              <h2 className="text-orange-400 text-sm font-medium uppercase tracking-wider mb-2">
                {t("Local Storage")}
              </h2>
              <p className="text-gray-100 text-sm leading-relaxed">
                {t(
                  "We store your calculator preferences locally, including excluded item categories, threshold settings, sort options, and custom price overrides. If you use the Ritual Tracker, its countdowns, sacrifices, returned rewards, notes, and price snapshots are stored in IndexedDB in this browser. This data stays on your device and is not uploaded to Cultist Circle.",
                )}
              </p>
            </div>

            <div className="p-3 bg-gray-800/90 rounded-lg shadow-md">
              <h2 className="text-orange-400 text-sm font-medium uppercase tracking-wider mb-2">
                {t("Analytics")}
              </h2>
              <p className="text-gray-100 text-sm leading-relaxed">
                {t(
                  "We use Google Analytics and PostHog to understand how players use our calculator. This helps us improve features like item filtering, price thresholds, and category management. Analytics only run when you allow them through the cookie preferences panel.",
                )}
              </p>
            </div>

            <div className="p-3 bg-gray-800/90 rounded-lg shadow-md">
              <h2 className="text-orange-400 text-sm font-medium uppercase tracking-wider mb-2">
                {t("Base Value Lab Login")}
              </h2>
              <p className="text-gray-100 text-sm leading-relaxed">
                {t(
                  "If you log in with Discord to send a Base Value Lab test, we store your Discord ID, username, display name and profile picture with the tests you send. Your username appears next to your tests once they count. A cookie keeps you logged in for up to 90 days. We never see your email or messages. To have this data deleted, email cultistcirclecalculator@gmail.com.",
                )}
              </p>
            </div>

            <div className="p-3 bg-gray-800/90 rounded-lg shadow-md">
              <h2 className="text-orange-400 text-sm font-medium uppercase tracking-wider mb-2">
                {t("Your Control")}
              </h2>
              <ul className="text-gray-100 text-sm leading-relaxed list-disc pl-4 space-y-1">
                <li>
                  {t(
                    "Clear browser data to reset calculator preferences and custom settings",
                  )}
                </li>
                <li>
                  {t(
                    "Export Ritual Tracker history as JSON or CSV, or delete it separately from calculator settings",
                  )}
                </li>
                <li>
                  {t(
                    "Use browser settings or extensions to opt-out of analytics",
                  )}
                </li>
              </ul>
            </div>
          </div>

          <p className="text-xs text-gray-400 text-center">
            {t("Last updated: December 12, 2026")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
