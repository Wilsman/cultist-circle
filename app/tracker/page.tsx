import { TrackerDashboard } from "@/components/ritual-tracker/tracker-dashboard";
import { TRACKER_SEO, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(TRACKER_SEO);

export default function TrackerPage() {
  return <TrackerDashboard />;
}
