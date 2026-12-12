import type { Metadata } from "next";
import { ReviewPage } from "@/components/base-value-lab/review-page";

// Linked only for reviewers, and kept out of search results like the lab.
export const metadata: Metadata = {
  title: "Base Value Lab review",
  robots: { index: false, follow: false },
};

export default function BaseValueReviewPage() {
  return <ReviewPage />;
}
