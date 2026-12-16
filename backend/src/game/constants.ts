import type { PlayerLimits } from "../../../shared/types.js";

export const FINISH_DISTANCE = 100;
export const COUNTDOWN_MS = 3000;
export const BLOCK_MS = 500;
export const RACE_TIMEOUT_MS = 60000;
export const SOLO_LIMITS: PlayerLimits = { min: 1, max: 1 };
export const LOCAL_LIMITS: PlayerLimits = { min: 2, max: 2 };
export const ONLINE_LIMITS: PlayerLimits = { min: 2, max: 4 };
