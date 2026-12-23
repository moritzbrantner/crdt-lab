import type { Metadata } from "next";

import { Costs } from "../../components/costs";

export const metadata: Metadata = {
  title: "Costs",
  description: "What two list algorithms store and send to keep the same order.",
};

export default function Page() {
  return <Costs />;
}
