import type { Metadata } from "next";
import { MyTestsPage } from "@/components/base-value-lab/my-tests-page";

// Only shows the visitor's own tests, so search engines have nothing to see.
export const metadata: Metadata = {
  title: "Base Value Lab my tests",
  robots: { index: false, follow: false },
};

export default function BaseValueMyTestsPage() {
  return <MyTestsPage />;
}
