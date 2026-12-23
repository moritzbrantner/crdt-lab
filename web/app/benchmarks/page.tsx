import type { Metadata } from "next";

import { Benchmarks } from "../../components/benchmarks";

export const metadata: Metadata = {
  title: "Benchmarks",
  description: "What two list algorithms store and send to keep the same order.",
};

export default function Page() {
  return <Benchmarks />;
}
