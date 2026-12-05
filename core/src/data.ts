import constants from "../../spec/data/constants.json"
import expressions from "../../spec/data/expressions.json"
import acts from "../../spec/data/acts.json"
import config from "../../spec/data/config.json"

export const C = constants
export const EXPR = expressions
export const ACTS = acts
export const CONFIG = config

export type ExprName = keyof typeof expressions.expressions
export type ActName = keyof typeof acts.acts
export const EXPR_NAMES = Object.keys(expressions.expressions) as ExprName[]
export const ACT_NAMES = acts.order as ActName[]
export const CHANNELS = constants.springs.channels.map((c) => c[0] as string)
export const isExpr = (n: unknown): n is ExprName => typeof n === "string" && Object.prototype.hasOwnProperty.call(expressions.expressions, n)
export const isAct = (n: unknown): n is ActName => typeof n === "string" && Object.prototype.hasOwnProperty.call(acts.acts, n)
