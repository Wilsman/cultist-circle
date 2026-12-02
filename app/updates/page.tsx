import { UpdatesContent } from "./updates-content";
import { UPDATES_SEO, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(UPDATES_SEO);

export default function UpdatesPage() {
  return <UpdatesContent />;
}
