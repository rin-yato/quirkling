/** Renders the Open Graph card (1200×630) to site/public/og.png. Run: bun tools/og.ts */
import { chromium } from "playwright-core"
import { create, pose, renderSVG } from "../core/src"

const root = new URL("..", import.meta.url).pathname
const face = (expr: string, seed: number) => { const s = create({}, { seed, expr, hostSize: 340 }); return renderSVG(s.cfg, pose(s), { id: "og-" + expr }) }
const font = async (p: string) => Buffer.from(await Bun.file(root + p).arrayBuffer()).toString("base64")
const serif = await font("site/public/fonts/geist-serif/GeistSerif-Regular.woff2")
const sans = await font("site/node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2")

const html = `<!doctype html><style>
@font-face { font-family: S; src: url(data:font/woff2;base64,${serif}) }
@font-face { font-family: I; src: url(data:font/woff2;base64,${sans}) }
* { margin: 0 } body { width: 1200px; height: 630px; background: #FAF9F6; color: #1C1B19; font-family: I; display: flex; align-items: center; padding: 0 84px; box-sizing: border-box; gap: 40px }
.t { flex: 1 } .k { font-size: 26px; display: flex; align-items: center; gap: 12px; margin-bottom: 34px; font-weight: 600 }
.k svg { width: 40px; height: 40px } h1 { font-family: S; font-weight: 400; font-size: 76px; line-height: 1.02; letter-spacing: -1.5px }
p { margin-top: 28px; font-size: 28px; color: #6B6862 } .m { width: 380px; height: 380px; background: #F1EFEA; border-radius: 48px; display: grid; place-items: center }
.m svg { width: 300px; height: 300px }
</style><div class="t"><div class="k">${face("neutral", 1)}Quirkling</div><h1>A small, slightly silly face that pays attention.</h1><p>Any shape, any stack, frame for frame.</p></div><div class="m">${face("happy", 1)}</div>`

const exe = process.env.CHROME ?? undefined
const b = await chromium.launch(exe ? { executablePath: exe } : {})
const pg = await b.newPage({ viewport: { width: 1200, height: 630 } })
await pg.setContent(html); await pg.evaluate(() => document.fonts.ready)
await pg.screenshot({ path: root + "site/public/og.png" })
await b.close()
console.log("wrote site/public/og.png")