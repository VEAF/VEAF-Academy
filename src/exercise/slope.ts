import { TOUCHDOWN_M } from '../sim/flight'
import { FT_TO_M } from '../sim/geo'

/** The usual slope of a final. */
const SLOPE_DEG = 3
/** Height of that slope at this place, `along` the runway from its threshold. */
export const slopeHeightFt = (along: number) => ((TOUCHDOWN_M - along) * Math.tan((SLOPE_DEG * Math.PI) / 180)) / FT_TO_M
