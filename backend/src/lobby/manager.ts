import { randomUUID } from "node:crypto";
import type {
	Game,
	Lobby,
	LobbyErrorCode,
	LobbyMember,
} from "../../../shared/types.js";
import { ONLINE_LIMITS } from "../game/constants.js";
import * as engine from "../game/engine.js";

export const lobbies = new Map<string, Lobby>();

const games = new Map<string, Game>();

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

export function findGameOf(lobby: Lobby): Game | undefined {
	return lobby.gameId === null ? undefined : games.get(lobby.gameId);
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

// What the server needs to know to notify the right players:
// lobby.members only holds the players who are still there.
export type LobbyUpdate = {
	lobby: Lobby;
	closed: boolean;
};

export function leaveLobby(playerId: string, now: number): LobbyUpdate {
	const lobby = findLobbyOf(playerId);
	if (!lobby) throw new LobbyError("NOT_IN_LOBBY");

	lobby.members = lobby.members.filter((m) => m.id !== playerId);

	if (lobby.status === "racing") {
		// Definitive abandon. The race goes on even if the creator left:
		// finishRace decides what happens to the lobby.
		const game = findGameOf(lobby);
		if (game) engine.leaveGame(game, playerId, now);
		return { lobby, closed: false };
	}

	const closed = playerId === lobby.creatorId;
	if (closed) lobbies.delete(lobby.id);
	return { lobby, closed };
}

export function startRace(playerId: string, now: number): Lobby {
	const lobby = findLobbyOf(playerId);
	if (!lobby) throw new LobbyError("NOT_IN_LOBBY");
	if (lobby.creatorId !== playerId) throw new LobbyError("NOT_CREATOR");
	if (lobby.status === "racing") throw new LobbyError("LOBBY_RACING");

	// The engine refuses the start if there are not enough players, so the
	// lobby is only modified once the game has really started.
	const game = engine.createGame(ONLINE_LIMITS);
	for (const m of lobby.members) engine.addPlayer(game, m.id);
	engine.startGame(game, now);

	games.set(game.id, game);
	lobby.gameId = game.id;
	lobby.status = "racing";
	return lobby;
}

// The lobby reopens if its creator is still a member, otherwise it is
// destroyed (contract §6.3).
export function finishRace(lobby: Lobby): LobbyUpdate {
	if (lobby.gameId !== null) games.delete(lobby.gameId);
	lobby.gameId = null;
	lobby.status = "open";

	const closed = !lobby.members.some((m) => m.id === lobby.creatorId);
	if (closed) lobbies.delete(lobby.id);
	return { lobby, closed };
}
