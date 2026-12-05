import type { APIRoute, GetStaticPaths } from "astro"
import { DATA_FILES, dataText } from "../../lib/llms"

/** The normative data files (spec/data/*.json), served next to /spec.md at build time. */
export const getStaticPaths: GetStaticPaths = () => DATA_FILES.map((name) => ({ params: { name } }))

export const GET: APIRoute = ({ params }) => new Response(dataText(params.name!), { headers: { "content-type": "application/json; charset=utf-8" } })
