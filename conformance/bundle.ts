/**
 * Bundles the conformance CLI with every scenario and golden into one Node-compatible file, site/dist/conformance.mjs,
 * so an agent can check a port without the repo: `node conformance.mjs --runner "<command>"`. Runs after the site build.
 */
import { mkdtempSync, rmSync, writeFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { loadItems } from "./cli/items"

const root = new URL("..", import.meta.url).pathname
const outFile = join(root, "site/dist/conformance.mjs")
const tmp = mkdtempSync(join(root, "conformance/.bundle-"))
try {
  const items = loadItems(root)
  writeFileSync(join(tmp, "items.json"), JSON.stringify(items))
  writeFileSync(join(tmp, "entry.ts"), `import items from "./items.json"\nimport { main } from ${JSON.stringify(join(root, "conformance/cli/run.ts"))}\nprocess.exit(await main(process.argv.slice(2), items as any))\n`)
  const r = await Bun.build({ entrypoints: [join(tmp, "entry.ts")], target: "node", format: "esm", minify: true })
  if (!r.success) { console.error(r.logs); process.exit(1) }
  const banner = `#!/usr/bin/env node\n// quirkling-conformance (spec 0.1): ${items.length} checks with their goldens embedded. MIT.\n// Usage: node conformance.mjs --runner "<command that starts your runner>" [--level L0..L4] [--only id,id] [--tol 1e-4] [--report file]\n`
  writeFileSync(outFile, banner + (await r.outputs[0].text()))
  console.log(`conformance.mjs: ${items.length} checks, ${(statSync(outFile).size / 1024).toFixed(0)} KB`)
} finally { rmSync(tmp, { recursive: true, force: true }) }