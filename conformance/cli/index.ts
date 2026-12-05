#!/usr/bin/env bun
/**
 * quirkling-conformance, run from a checkout of the repo:
 *   bun conformance/cli/index.ts --runner "<command>" [--level L0..L4] [--only id,id] [--tol 1e-4] [--report file] [--jobs 8]
 * Without the repo, use the bundled single file served next to the spec: /conformance.mjs (see conformance/bundle.ts).
 */
import { fileURLToPath } from "node:url"
import { loadItems } from "./items"
import { main } from "./run"

process.exit(await main(process.argv.slice(2), loadItems(fileURLToPath(new URL("../../", import.meta.url)))))