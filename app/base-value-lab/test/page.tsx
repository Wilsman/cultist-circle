import type { Metadata } from "next";
import { BaseValueLab } from "@/components/base-value-lab/base-value-lab";

export const metadata: Metadata = {
  title: "Base Value Lab test",
  robots: { index: false, follow: false },
};

export default function LabTestPage() {
  return <BaseValueLab view="test" />;
}
