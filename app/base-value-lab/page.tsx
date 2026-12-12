import type { Metadata } from "next";
import { BaseValueLab } from "@/components/base-value-lab/base-value-lab";

// Anyone can take part through the site menu. Still kept out of search results.
export const metadata: Metadata = {
  title: "Base Value Lab",
  robots: { index: false, follow: false },
};

export default function BaseValueLabPage() {
  return <BaseValueLab view="overview" />;
}
