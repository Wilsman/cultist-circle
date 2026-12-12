"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export const SETTINGS_OPEN_EVENT = "cc:open-settings";

export function openSettings() {
  document.dispatchEvent(new CustomEvent(SETTINGS_OPEN_EVENT));
}

// The panel and the item data it shows load only on first use.
const StoredSettingsPane = dynamic(
  () => import("@/components/stored-settings-pane"),
  { ssr: false },
);

/**
 * Opens the settings on top of the current page. The calculator opens its own
 * panel, which also updates the selection on screen.
 */
export function SettingsCommand() {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);

  useEffect(() => {
    if (pathname === "/") return;
    const show = () => setOpenOn(pathname);
    document.addEventListener(SETTINGS_OPEN_EVENT, show);
    return () => {
      document.removeEventListener(SETTINGS_OPEN_EVENT, show);
      setOpenOn(null);
    };
  }, [pathname]);

  if (openOn === null || openOn !== pathname) return null;
  return <StoredSettingsPane onClose={() => setOpenOn(null)} />;
}
