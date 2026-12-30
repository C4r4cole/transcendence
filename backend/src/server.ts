import { randomUUID } from "node:crypto";
import fastifyWebsocket from "@fastify/websocket";
import Fastify from "fastify";
import type { WebSocket } from "ws";
import type {
	ErrorCode,
	ErrorMessage,
	Game,
	Lobby,
	LobbyClosedMessage,
	LobbyListMessage,
	LobbyStateMessage,
	LobbySummary,
	StateMessage,
	WelcomeMessage,
} from "../../shared/types.js";
import { ONLINE_LIMITS } from "./game/constants.js";
import * as engine from "./game/engine.js";
import { forgetGame, logState } from "./gameLog.js";
import {
	createLobby,
	findGameOf,
	findLobbyOf,
	finishRace,
	joinLobby,
	LobbyError,
	type LobbyUpdate,
	leaveLobby,
	lobbies,
	startRace,
} from "./lobby/manager.js";
import { isValidName, parseClientMessage } from "./websocket/messages.js";

const TICK_MS = 50;

const app = Fastify();

await app.register(fastifyWebsocket);

type ClientConnection = {
	socket: WebSocket;
	name: string | null;
};

const clients = new Map<string, ClientConnection>();

// Runs a manager or engine call. A refusal (LobbyError, GameError) is given to
// onRefused; any other exception is a bug, logged without killing the server.
function tryAction(
	call: () => void,
	onRefused: (code: ErrorCode) => void,
): void {
	try {
		call();
	} catch (e) {
		if (e instanceof LobbyError || e instanceof engine.GameError) {
			onRefused(e.code);
			return;
		}
		console.error("[server] unexpected error:", e);
	}
}

function buildLobbyList(lobbies: Map<string, Lobby>): LobbySummary[] {
	return Array.from(lobbies.values(), (l) => ({
		id: l.id,
		creatorName: l.members.find((m) => m.id === l.creatorId)?.name ?? "",
		playerCount: l.members.length,
		maxPlayers: ONLINE_LIMITS.max,
		status: l.status,
	}));
}

// Sent to the lobby members, not to game.players: a player who left the race
// stays in game.players (abandoned) but may already be in another lobby.
function broadcastGame(game: Game, lobby: Lobby) {
	const msg = JSON.stringify({ type: "state", game } satisfies StateMessage);
	for (const m of lobby.members) clients.get(m.id)?.socket.send(msg);
}

function broadcastLobby(lobby: Lobby) {
	const msg = JSON.stringify({
		type: "lobbyState",
		lobby,
	} satisfies LobbyStateMessage);
	for (const m of lobby.members) clients.get(m.id)?.socket.send(msg);
}

function broadcastLobbyList(lobbies: Map<string, Lobby>) {
	for (const [id, c] of clients) {
		if (c.name !== null && findLobbyOf(id) === undefined)
			sendLobbyList(c.socket, lobbies);
	}
}

function broadcastLobbyClosed(lobby: Lobby) {
	const msg = JSON.stringify({
		type: "lobbyClosed",
		lobbyId: lobby.id,
		reason: "creatorLeft",
	} satisfies LobbyClosedMessage);
	for (const m of lobby.members) clients.get(m.id)?.socket.send(msg);
}

function sendLobbyList(socket: WebSocket, lobbies: Map<string, Lobby>) {
	socket.send(
		JSON.stringify({
			type: "lobbyList",
			lobbies: buildLobbyList(lobbies),
		} satisfies LobbyListMessage),
	);
}

// Tells the remaining members what happened to their lobby, then refreshes the
// list of everyone who is not in a lobby (including players who just left one).
function broadcastLobbyUpdate({ lobby, closed }: LobbyUpdate) {
	if (closed) broadcastLobbyClosed(lobby);
	else broadcastLobby(lobby);
	broadcastLobbyList(lobbies);
}

const onConnection = (socket: WebSocket) => {
	const playerId = randomUUID();

	const clientConnection: ClientConnection = {
		socket,
		name: null,
	};
	clients.set(playerId, clientConnection);

	console.log("Clients connected:", clients.size);

	const sendError = (code: ErrorCode): void => {
		socket.send(
			JSON.stringify({ type: "error", code } satisfies ErrorMessage),
		);
	};

	socket.on("message", (raw) => {
		const message = parseClientMessage(raw);
		if (message === null) {
			sendError("INVALID_MESSAGE");
			return;
		}

		if (message.type === "hello") {
			if (clientConnection.name !== null) {
				sendError("ALREADY_IDENTIFIED");
				return;
			}

			const name = message.name;
			if (!isValidName(name)) {
				sendError("INVALID_NAME");
				return;
			}
			if (isNameTaken(name)) {
				sendError("NAME_TAKEN");
				return;
			}

			clientConnection.name = name;

			socket.send(
				JSON.stringify({
					type: "welcome",
					playerId,
					name,
				} satisfies WelcomeMessage),
			);
			sendLobbyList(socket, lobbies);
			return;
		}

		const name = clientConnection.name;
		if (name === null) {
			sendError("NOT_IDENTIFIED");
			return;
		}

		switch (message.type) {
			case "listLobbies": {
				sendLobbyList(socket, lobbies);
				return;
			}
			case "createLobby": {
				tryAction(() => {
					const lobby = createLobby({ id: playerId, name });
					broadcastLobbyUpdate({ lobby, closed: false });
				}, sendError);
				return;
			}
			case "joinLobby": {
				tryAction(() => {
					const lobby = joinLobby(message.lobbyId, {
						id: playerId,
						name,
					});
					broadcastLobbyUpdate({ lobby, closed: false });
				}, sendError);
				return;
			}
			case "leaveLobby": {
				tryAction(() => {
					broadcastLobbyUpdate(
						leaveLobby(playerId, performance.now()),
					);
				}, sendError);
				return;
			}
			case "startRace": {
				tryAction(() => {
					const lobby = startRace(playerId, performance.now());
					broadcastLobbyUpdate({ lobby, closed: false });
				}, sendError);
				return;
			}
			case "input": {
				// Outside a race, inputs are ignored (contract §7.1).
				const lobby = findLobbyOf(playerId);
				const game = lobby && findGameOf(lobby);
				if (game === undefined) return;

				tryAction(() => {
					engine.handleInput(
						game,
						playerId,
						message.key,
						performance.now(),
					);
				}, sendError);
				return;
			}
			default:
				message satisfies never;
		}
	});

	socket.on("close", () => {
		clients.delete(playerId);

		// Same effect as leaving. Not being in a lobby is fine here.
		tryAction(
			() => broadcastLobbyUpdate(leaveLobby(playerId, performance.now())),
			() => {},
		);
	});
};

const start = async () => {
	try {
		app.get("/ws", { websocket: true }, onConnection);

		await app.listen({ port: 3000, host: "0.0.0.0" });
		console.log("server started");
	} catch (err) {
		console.error(err);
		process.exit(1);
	}
};

start();

setInterval(() => {
	const now = performance.now();

	for (const l of lobbies.values()) {
		const game = findGameOf(l);
		if (game === undefined) continue;

		tryAction(
			() => engine.updateGame(game, now),
			() => {},
		);
		broadcastGame(game, l);
		logState(game);
		if (game.status !== "finished") continue;

		forgetGame(game.id);
		broadcastLobbyUpdate(finishRace(l));
	}
}, TICK_MS);

function isNameTaken(name: string): boolean {
	for (const c of clients.values()) {
		if (c.name === name) return true;
	}
	return false;
}
