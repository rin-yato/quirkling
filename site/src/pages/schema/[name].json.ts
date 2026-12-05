import type { APIRoute, GetStaticPaths } from "astro"
import { SCHEMA_FILES, schemaText } from "../../lib/llms"

/** The JSON Schemas (spec/schema/*.json), served at /schema/<name>.json to match their `$id`s. */
export const getStaticPaths: GetStaticPaths = () => SCHEMA_FILES.map((name) => ({ params: { name } }))

export const GET: APIRoute = ({ params }) => new Response(schemaText(params.name!), { headers: { "content-type": "application/schema+json; charset=utf-8" } })
