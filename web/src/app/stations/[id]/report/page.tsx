import type { Metadata } from "next";
import { Report } from "@/components/Report";

export const metadata: Metadata = { title: "Report" };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  return <Report id={(await params).id} />;
}
