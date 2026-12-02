import { ScanWithCommit } from "@/components/stash-scan/scan-with-commit";
import { ENABLE_STASH_SCAN } from "@/config/feature-flags";
import { notFound } from "next/navigation";
import { SCAN_SEO, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(SCAN_SEO);

export default function ScanPage() {
  if (!ENABLE_STASH_SCAN) notFound();
  return <ScanWithCommit />;
}
