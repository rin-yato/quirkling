import type { APIRoute } from "astro"
import { specText } from "../lib/llms"

/** The whole spec, served as plain Markdown from spec/SPEC.md at build time. */
export const GET: APIRoute = () => new Response(specText(), { headers: { "content-type": "text/markdown; charset=utf-8" } })
