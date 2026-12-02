import { FAQ_SEO, pageMetadata } from "@/lib/seo";

// The page is a client component, so its metadata lives here.
export const metadata = pageMetadata(FAQ_SEO);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
