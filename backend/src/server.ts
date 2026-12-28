import { randomUUID } from "node:crypto";
import fastifyWebsocket from "@fastify/websocket";
import Fastify from "fastify";
import type { RawData, WebSocket } from "ws";
import type {
	ClientMessage,
	CreateLobbyMessage,
	ErrorMessage,
	Game,
	GameErrorCode,
	HelloMessage,
	InputMessage,
	JoinLobbyMessage,
	LeaveLobbyMessage,
	ListLobbiesMessage,
	Lobby,
	LobbyClosedMessage,
	LobbyListMessage,
	LobbyMember,
	LobbyStateMessage,
	LobbySummary,
	StartRaceMessage,
	StateMessage,
	WelcomeMessage,
} from "../../shared/types.js";
import { ONLINE_LIMITS } from "./game/constants.js";
import * as engine from "./game/engine.js";
import { forgetGame, logState } from "./gameLog.js";

const TICK_MS = 50;

const app = Fastify();

await app.register(fastifyWebsocket);

type ClientConnection = {
	socket: WebSocket;
	name: string | null;
	lobbyId: string | null;
};

const clients = new Map<string, ClientConnection>();
const lobbies = new Map<string, Lobby>();

const games = new Map<string, Game>();

function isInputMessage(value: unknown): value is InputMessage {
	if (value === null || typeof value !== "object") return false;

	if (!("type" in value) || !("key" in value)) return false;

	if (value.type !== "input") return false;
	if (value.key !== "left" && value.key !== "right") return false;

	return true;
}

function isHelloMessage(value: unknown): value is HelloMessage {
	if (value === null || typeof value !== "object") return false;

	if (!("type" in value) || !("name" in value)) return false;

	if (value.type !== "hello") return false;
	if (typeof value.name !== "string") return false;

	return true;
}

function isCreateLobbyMessage(value: unknown): value is CreateLobbyMessage {
	if (value === null || typeof value !== "object") return false;

	if (!("type" in value)) return false;

	if (value.type !== "createLobby") return false;

	return true;
}

function isListLobbiesMessage(value: unknown): value is ListLobbiesMessage {
	if (value === null || typeof value !== "object") return false;

	if (!("type" in value)) return false;

	if (value.type !== "listLobbies") return false;

	return true;
}

function isJoinLobbyMessage(value: unknown): value is JoinLobbyMessage {
	if (value === null || typeof value !== "object") return false;

	if (!("type" in value) || !("lobbyId" in value)) return false;

	if (value.type !== "joinLobby") return false;

	if (typeof value.lobbyId !== "string") return false;

	return true;
}

function isLeaveLobbyMessage(value: unknown): value is LeaveLobbyMessage {
	if (value === null || typeof value !== "object") return false;

	if (!("type" in value)) return false;

	if (value.type !== "leaveLobby") return false;

	return true;
}

function isStartRaceMessage(value: unknown): value is StartRaceMessage {
	if (value === null || typeof value !== "object") return false;

	if (!("type" in value)) return false;

	if (value.type !== "startRace") return false;

	return true;
}

function isValidName(value: string): boolean {
	const regex = /^[a-zA-Z0-9_-]{3,16}$/;
	return regex.test(value);
}

function isNameTaken(name: string): boolean {
	for (const c of clients.values()) {
		if (c.name === name) return true;
	}
	return false;
}

function tryEngine(
	gameId: string,
	call: () => void,
	onRefused: (code: GameErrorCode) => void,
): void {
	try {
		call();
	} catch (e) {
		if (e instanceof engine.GameError) {
			onRefused(e.code);
			return;
		}
		console.error(`[game ${gameId}] engine bug:`, e);
		// closeGame(gameId);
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

function broadcastGame(game: Game) {
	const msg = JSON.stringify({ type: "state", game } satisfies StateMessage);
	for (const p of game.players) clients.get(p.id)?.socket.send(msg);
}

function broadcastLobby(lobby: Lobby) {
	const msg = JSON.stringify({
		type: "lobbyState",
		lobby,
	} satisfies LobbyStateMessage);
	for (const m of lobby.members) clients.get(m.id)?.socket.send(msg);
}

function broadcastLobbyList(lobbies: Map<string, Lobby>) {
	for (const c of clients.values()) {
		if (c.name !== null && c.lobbyId === null)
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

// Destroys the lobby: members are told and go back to the lobby list.
// The caller sends the updated lobbyList.
function closeLobby(lobby: Lobby) {
	broadcastLobbyClosed(lobby);
	for (const m of lobby.members) {
		const c = clients.get(m.id);
		if (c) c.lobbyId = null;
	}
	lobbies.delete(lobby.id);
}

// Contract §6 "Fin de course": the lobby reopens if its creator is still
// a member, otherwise it is destroyed.
function onRaceFinished(lobby: Lobby) {
	if (lobby.members.some((m) => m.id === lobby.creatorId)) {
		lobby.status = "open";
		lobby.gameId = null;
		broadcastLobby(lobby);
	} else {
		closeLobby(lobby);
	}
	broadcastLobbyList(lobbies);
}

// Contract §6 "Quitter": the leaver is removed from members first, so the
// messages below only reach the remaining members.
function leaveLobby(
	lobby: Lobby,
	playerId: string,
	clientConnection: ClientConnection,
) {
	lobby.members = lobby.members.filter((m) => m.id !== playerId);
	clientConnection.lobbyId = null;

	if (lobby.status === "racing") {
		// Definitive abandon. The race goes on even if the creator left:
		// the tick ends it and onRaceFinished decides the lobby's fate.
		const game =
			lobby.gameId === null ? undefined : games.get(lobby.gameId);
		if (game !== undefined)
			tryEngine(
				game.id,
				() => engine.leaveGame(game, playerId, performance.now()),
				(code) =>
					console.error(`[game ${game.id}] leave refused: ${code}`),
			);
		broadcastLobby(lobby);
	} else if (playerId === lobby.creatorId) {
		closeLobby(lobby);
	} else {
		broadcastLobby(lobby);
	}
	broadcastLobbyList(lobbies);
}

function parseClientMessage(raw: RawData): ClientMessage | null {
	let message: unknown;
	try {
		message = JSON.parse(raw.toString());
	} catch {
		return null;
	}

	if (
		isHelloMessage(message) ||
		isListLobbiesMessage(message) ||
		isCreateLobbyMessage(message) ||
		isJoinLobbyMessage(message) ||
		isLeaveLobbyMessage(message) ||
		isStartRaceMessage(message) ||
		isInputMessage(message)
	)
		return message;
	return null;
}

const onConnection = (socket: WebSocket) => {
	const playerId = randomUUID();

	const clientConnection: ClientConnection = {
		socket,
		name: null,
		lobbyId: null,
	};
	clients.set(playerId, clientConnection);

	console.log("Clients connected:", clients.size);

	const sendError = (code: ErrorMessage["code"]): void => {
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
				if (clientConnection.lobbyId !== null) {
					sendError("ALREADY_IN_LOBBY");
					return;
				}

				const member: LobbyMember = {
					id: playerId,
					name: name,
				};

				const lobby: Lobby = {
					id: randomUUID(),
					creatorId: playerId,
					members: [member],
					status: "open",
					gameId: null,
				};

				clientConnection.lobbyId = lobby.id;

				lobbies.set(lobby.id, lobby);

				broadcastLobby(lobby);
				broadcastLobbyList(lobbies);
				return;
			}
			case "joinLobby": {
				if (clientConnection.lobbyId !== null) {
					sendError("ALREADY_IN_LOBBY");
					return;
				}

				const joinLobby = lobbies.get(message.lobbyId);

				if (joinLobby === undefined) {
					sendError("LOBBY_NOT_FOUND");
					return;
				}

				if (joinLobby.status === "racing") {
					sendError("LOBBY_RACING");
					return;
				}

				if (joinLobby.members.length >= ONLINE_LIMITS.max) {
					sendError("LOBBY_FULL");
					return;
				}

				const member: LobbyMember = {
					id: playerId,
					name: name,
				};

				joinLobby.members.push(member);

				clientConnection.lobbyId = message.lobbyId;

				broadcastLobby(joinLobby);
				broadcastLobbyList(lobbies);
				return;
			}
			case "leaveLobby": {
				if (clientConnection.lobbyId === null) {
					sendError("NOT_IN_LOBBY");
					return;
				}

				const lobby = lobbies.get(clientConnection.lobbyId);

				if (lobby === undefined) return;

				leaveLobby(lobby, playerId, clientConnection);
				return;
			}
			case "startRace": {
				if (clientConnection.lobbyId === null) {
					sendError("NOT_IN_LOBBY");
					return;
				}

				const lobby = lobbies.get(clientConnection.lobbyId);

				if (lobby === undefined) {
					sendError("NOT_IN_LOBBY");
					return;
				}

				if (lobby.creatorId !== playerId) {
					sendError("NOT_CREATOR");
					return;
				}

				if (lobby.status === "racing") {
					sendError("LOBBY_RACING");
					return;
				}

				if (lobby.members.length < ONLINE_LIMITS.min) {
					sendError("NOT_ENOUGH_PLAYERS");
					return;
				}

				const game = engine.createGame(ONLINE_LIMITS);

				tryEngine(
					game.id,
					() => {
						for (const m of lobby.members) {
							engine.addPlayer(game, m.id);
						}
						engine.startGame(game, performance.now());
						games.set(game.id, game);
						lobby.gameId = game.id;
						lobby.status = "racing";

						broadcastLobby(lobby);
						broadcastLobbyList(lobbies);
					},
					sendError,
				);
				return;
			}
			case "input": {
				if (clientConnection.lobbyId === null) return;

				const lobby = lobbies.get(clientConnection.lobbyId);

				if (lobby === undefined) return;

				if (lobby.gameId === null) return;

				const game = games.get(lobby.gameId);

				if (game === undefined) return;

				tryEngine(
					game.id,
					() => {
						engine.handleInput(
							game,
							playerId,
							message.key,
							performance.now(),
						);
					},
					sendError,
				);
				return;
			}
			default:
				message satisfies never;
		}
	});

	socket.on("close", () => {
		clients.delete(playerId);

		if (clientConnection.lobbyId === null) return;
		const myLobby = lobbies.get(clientConnection.lobbyId);
		if (!myLobby) return;

		leaveLobby(myLobby, playerId, clientConnection);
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
		if (l.status !== "racing" || l.gameId === null) continue;
		const game = games.get(l.gameId);
		if (game === undefined) continue;

		tryEngine(
			game.id,
			() => engine.updateGame(game, now),
			() => {},
		);
		broadcastGame(game);
		logState(game);
		if (game.status !== "finished") continue;

		games.delete(game.id);
		forgetGame(game.id);
		onRaceFinished(l);
	}
}, TICK_MS);
