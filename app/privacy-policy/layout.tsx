import { PRIVACY_SEO, pageMetadata } from "@/lib/seo";

// The page is a client component, so its metadata lives here.
export const metadata = pageMetadata(PRIVACY_SEO);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
