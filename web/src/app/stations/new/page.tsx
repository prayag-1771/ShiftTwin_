import type { Metadata } from "next";
import { StationEditor } from "@/components/editor/StationEditor";

export const metadata: Metadata = { title: "Add a station" };

export default function NewStation() {
  return <StationEditor />;
}
