import type { Metadata } from "next";
import { Studio } from "@/components/studio/Studio";

export const metadata: Metadata = { title: "Station" };

export default async function StationPage({ params }: { params: Promise<{ id: string }> }) {
  return <Studio id={(await params).id} />;
}
