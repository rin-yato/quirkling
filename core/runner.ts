#!/usr/bin/env bun
/**
 * Reference runner (spec §15.4). stdin: one scenario or vector JSON. stdout: a JSONL trace (scenario)
 * or a single JSON line (vector). Any port ships a program with the same contract.
 */
import { runScenario, runVector, roundDeep } from "./src/harness"

const input = JSON.parse(await Bun.stdin.text())
if (input.kind && input.kind !== "scenario") {
  process.stdout.write(JSON.stringify(roundDeep(runVector(input))) + "\n")
} else {
  const { header, lines } = runScenario(input)
  let out = JSON.stringify(header) + "\n"
  for (const l of lines) out += JSON.stringify(l) + "\n"
  process.stdout.write(out)
}
