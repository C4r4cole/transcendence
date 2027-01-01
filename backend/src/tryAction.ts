import type { ErrorCode } from "../../shared/types.js";
import { GameError } from "./game/engine.js";
import { LobbyError } from "./lobby/manager.js";

// Runs a manager or engine call. A refusal (LobbyError, GameError) is given to
// onRefused; any other exception is a bug, logged without killing the server.
export function tryAction(
	call: () => void,
	onRefused: (code: ErrorCode) => void,
): void {
	try {
		call();
	} catch (e) {
		if (e instanceof LobbyError || e instanceof GameError) {
			onRefused(e.code);
			return;
		}
		console.error("[server] unexpected error:", e);
	}
}
