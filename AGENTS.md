# Repository instructions

## Semantic authority

- Keep CRDT operation semantics, merge behavior, invariant checks, deterministic replay, serialization, and measurements authoritative in Rust.
- Browser/WASM code may visualize and drive the Rust implementation; do not create a second JavaScript implementation of CRDT truth.
- Preserve stable replica, item/node, and operation identities. Do not model first-class moves as delete-plus-insert when identity is part of the experiment.

## Evaluation model

Keep these results separate in code, tests, documentation, and UI:

1. convergence after replicas observe the same operations;
2. structural validity and invariant preservation;
3. intent quality for concurrent user actions.

Convergence alone is not a success criterion.

## Determinism

- Make partitions, delayed/reordered/duplicate delivery, and reconnection reproducible.
- Preserve idempotent duplicate handling and deterministic replay from serialized scenarios or seeds.
- Prefer small adversarial scenarios that explain a semantic failure over opaque aggregate scores.

## Validation

- `cargo fmt --all -- --check`
- `cargo clippy --all-targets --all-features -- -D warnings`
- `cargo test --all-targets --all-features`
- `./scripts/performance.py check` compares the deterministic costs with `.performance/results.json`. Run `update` only for an intended change and explain the difference in the pull request.
- `./scripts/build-wasm.sh`, then in `web/`: `bun install`, `bun run check` and `bun run test:browser`

## Website

`web/` uses the stack shared by all labs: a Next.js static export with React, TypeScript, Tailwind 4 and `@moritzbrantner/ui`, and Bun for installs, scripts and unit tests. Next.js prerenders the pages. The shared frame is described in [project sites](https://github.com/moritzbrantner/ui/blob/main/docs/project-sites.md). `web/wasm/` is generated.

`web/test/journeys/model.ts` states what visitors can do and must see. It imports nothing from the site. Playwright runs journeys generated from it that use every action on every screen, so extend the model with each new page or control.

## Shared conventions

`conventions.json` selects this repository's modules from
[`coding-agent-conventions`](https://github.com/moritzbrantner/coding-agent-conventions).
No copy is kept here: read the current rules that cover your change at the source,
or list them with `coding-tooling conventions resolve`. This file wins where they
conflict.
