import type { Metadata } from "next";

import { TwoReplicas } from "../components/two-replicas";

export const metadata: Metadata = {
  title: "Two replicas",
  description: "Reorder one list on two disconnected replicas and deliver the moves later.",
};

export default function Page() {
  return <TwoReplicas />;
}
