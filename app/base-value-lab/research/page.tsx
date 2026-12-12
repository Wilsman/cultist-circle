import type { Metadata } from "next";
import { BaseValueLab } from "@/components/base-value-lab/base-value-lab";

export const metadata: Metadata = {
  title: "Base Value Lab research",
  robots: { index: false, follow: false },
};

export default function LabResearchPage() {
  return <BaseValueLab view="research" />;
}
