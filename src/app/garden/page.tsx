import type { Metadata } from "next";
import { InfiniteCanvas } from "./components/infinite-canvas";

export const metadata: Metadata = {
  title: "garden",
};

export default function Page() {
  return <InfiniteCanvas />;
}
