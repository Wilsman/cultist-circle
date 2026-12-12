import type { Metadata } from "next";
import { FeedbackInbox } from "@/components/feedback-inbox";

// Linked only for the owner, and kept out of search results.
export const metadata: Metadata = {
  title: "Feedback",
  robots: { index: false, follow: false },
};

export default function FeedbackPage() {
  return <FeedbackInbox />;
}
