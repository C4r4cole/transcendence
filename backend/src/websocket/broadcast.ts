import type { WebSocket } from "ws";
import type {
	Game,
	Lobby,
	LobbySummary,
	ServerMessage,
} from "../../../shared/types.js";
import { ONLINE_LIMITS } from "../game/constants.js";
import { findLobbyOf, type LobbyUpdate, lobbies } from "../lobby/manager.js";
import { clients } from "./clients.js";

export function send(socket: WebSocket, message: ServerMessage) {
	socket.send(JSON.stringify(message));
}

export function sendLobbyList(socket: WebSocket) {
	send(socket, { type: "lobbyList", lobbies: buildLobbyList() });
}

// Sent to the lobby members, not to game.players: a player who left the race
// stays in game.players (abandoned) but may already be in another lobby.
export function broadcastGame(game: Game, lobby: Lobby) {
	sendToMembers(lobby, { type: "state", game });
}

// Tells the remaining members what happened to their lobby, then refreshes the
// list of everyone who is not in a lobby (including players who just left one).
export function broadcastLobbyUpdate({ lobby, closed }: LobbyUpdate) {
	if (closed)
		sendToMembers(lobby, {
			type: "lobbyClosed",
			lobbyId: lobby.id,
			reason: "creatorLeft",
		});
	else sendToMembers(lobby, { type: "lobbyState", lobby });
	broadcastLobbyList();
}

function broadcastLobbyList() {
	for (const [id, c] of clients) {
		if (c.name !== null && findLobbyOf(id) === undefined)
			sendLobbyList(c.socket);
	}
}

function sendToMembers(lobby: Lobby, message: ServerMessage) {
	for (const m of lobby.members) {
		const client = clients.get(m.id);
		if (client) send(client.socket, message);
	}
}

function buildLobbyList(): LobbySummary[] {
	return Array.from(lobbies.values(), (l) => ({
		id: l.id,
		creatorName: l.members.find((m) => m.id === l.creatorId)?.name ?? "",
		playerCount: l.members.length,
		maxPlayers: ONLINE_LIMITS.max,
		status: l.status,
	}));
}
