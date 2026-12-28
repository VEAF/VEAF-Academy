import { TOUCHDOWN_M } from '../sim/flight'
import { FT_TO_M } from '../sim/geo'

/** The usual slope of a final. */
export const SLOPE_DEG = 3
/** Height of that slope at this place, `along` the runway from its threshold. */
export const slopeHeightFt = (along: number) => ((TOUCHDOWN_M - along) * Math.tan((SLOPE_DEG * Math.PI) / 180)) / FT_TO_M
/** The angle at which the touchdown point sees something at this height. Nothing: it is past that point. */
export const slopeSeenDeg = (along: number, heightFt: number) =>
  along < TOUCHDOWN_M ? (Math.atan2(heightFt * FT_TO_M, TOUCHDOWN_M - along) * 180) / Math.PI : undefined
