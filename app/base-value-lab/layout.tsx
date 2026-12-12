import type { ReactNode } from "react";
import { LabHeader } from "@/components/base-value-lab/lab-nav";

/** Keeps the lab's page links in place while moving between its pages. */
export default function BaseValueLabLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <>
      <LabHeader />
      {children}
    </>
  );
}
