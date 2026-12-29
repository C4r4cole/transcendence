import { randomUUID } from "node:crypto";
import type {
	Lobby,
	LobbyErrorCode,
	LobbyMember,
} from "../../../shared/types.js";
import { ONLINE_LIMITS } from "../game/constants.js";

export const lobbies = new Map<string, Lobby>();

export class LobbyError extends Error {
	readonly code: LobbyErrorCode;

	constructor(code: LobbyErrorCode, message?: string) {
		super(message ?? code);
		this.name = "LobbyError";
		this.code = code;
	}
}

export function findLobbyOf(playerId: string): Lobby | undefined {
	for (const l of lobbies.values()) {
		for (const m of l.members) {
			if (m.id === playerId) return l;
		}
	}
	return undefined;
}

export function createLobby(creator: LobbyMember): Lobby {
	if (findLobbyOf(creator.id)) throw new LobbyError("ALREADY_IN_LOBBY");

	const lobby: Lobby = {
		id: randomUUID(),
		creatorId: creator.id,
		members: [creator],
		status: "open",
		gameId: null,
	};

	lobbies.set(lobby.id, lobby);

	return lobby;
}

export function joinLobby(lobbyId: string, member: LobbyMember): Lobby {
	if (findLobbyOf(member.id)) throw new LobbyError("ALREADY_IN_LOBBY");

	const lobby = lobbies.get(lobbyId);
	if (!lobby) throw new LobbyError("LOBBY_NOT_FOUND");
	if (lobby.status === "racing") throw new LobbyError("LOBBY_RACING");
	if (lobby.members.length >= ONLINE_LIMITS.max)
		throw new LobbyError("LOBBY_FULL");

	lobby.members.push(member);
	return lobby;
}
