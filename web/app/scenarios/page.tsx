import type { Metadata } from "next";

import { ScenarioComparison } from "../../components/scenario-comparison";

export const metadata: Metadata = {
  title: "Scenarios",
  description: "Replay the same conflicts through two list algorithms and compare the results.",
};

export default function Page() {
  return <ScenarioComparison />;
}
