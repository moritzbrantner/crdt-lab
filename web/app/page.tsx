import type { Metadata } from "next";

import { TwoReplicas } from "../components/two-replicas";

export const metadata: Metadata = {
  // The home page does not get the title template of the layout beside it.
  title: { absolute: "Two replicas · CRDT Lab" },
  description: "Reorder one list on two disconnected replicas and deliver the moves later.",
};

export default function Page() {
  return <TwoReplicas />;
}
