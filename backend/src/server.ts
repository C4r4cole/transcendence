import { randomUUID } from "node:crypto";
import fastifyWebsocket from "@fastify/websocket";
import Fastify from "fastify";
import type { WebSocket } from "ws";
import type {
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
	Player,
	StartRaceMessage,
	StateMessage,
	WelcomeMessage,
} from "../../shared/types.js";
import { ONLINE_LIMITS } from "./game/constants.js";
import * as engine from "./game/engine.js";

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
let game = engine.createGame(ONLINE_LIMITS);
games.set(game.id, game);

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
	const lobbiesSummaries: LobbySummary[] = [];
	for (const l of lobbies.values()) {
		let creatorName: string = "";
		for (const m of l.members) {
			if (l.creatorId === m.id) {
				creatorName = m.name;
			}
		}

		const lobbySummary: LobbySummary = {
			id: l.id,
			creatorName: creatorName,
			playerCount: l.members.length,
			maxPlayers: ONLINE_LIMITS.max,
			status: l.status,
		};

		lobbiesSummaries.push(lobbySummary);
	}

	return lobbiesSummaries;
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

function leaveLobby(
	lobby: Lobby,
	playerId: string,
	clientConnection: ClientConnection,
) {
	if (lobby.status === "open") {
		if (playerId === lobby.creatorId) {
			let c = clients.get(playerId);
			if (c) c.lobbyId = null;
			broadcastLobbyClosed(lobby);
			for (const m of lobby.members) {
				c = clients.get(m.id);
				if (c) c.lobbyId = null;
			}
			lobbies.delete(lobby.id);
		} else {
			lobby.members = lobby.members.filter((m) => m.id !== playerId);
			clientConnection.lobbyId = null;
			broadcastLobby(lobby);
		}
		broadcastLobbyList(lobbies);
	}
}

const onConnection = (socket: WebSocket) => {
	const playerId = randomUUID();
	const myGame = game;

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
		let message: unknown;
		try {
			message = JSON.parse(raw.toString());
		} catch {
			return;
		}

		if (isHelloMessage(message)) {
			if (clientConnection.name !== null) {
				sendError("ALREADY_IDENTIFIED");
				return;
			}

			const name = message.name;
			if (!isValidName(name)) {
				sendError("INVALID_NAME");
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
		} else if (isCreateLobbyMessage(message)) {
			if (clientConnection.name === null) {
				sendError("NOT_IDENTIFIED");
				return;
			}

			if (clientConnection.lobbyId !== null) {
				sendError("ALREADY_IN_LOBBY");
				return;
			}

			const member: LobbyMember = {
				id: playerId,
				name: clientConnection.name,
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
		} else if (isListLobbiesMessage(message)) {
			if (clientConnection.name === null) {
				sendError("NOT_IDENTIFIED");
				return;
			}
			sendLobbyList(socket, lobbies);
			return;
		} else if (isJoinLobbyMessage(message)) {
			if (clientConnection.name === null) {
				sendError("NOT_IDENTIFIED");
				return;
			}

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
				name: clientConnection.name,
			};

			joinLobby.members.push(member);

			clientConnection.lobbyId = message.lobbyId;

			broadcastLobby(joinLobby);
			broadcastLobbyList(lobbies);
			return;
		} else if (isLeaveLobbyMessage(message)) {
			if (clientConnection.name === null) {
				sendError("NOT_IDENTIFIED");
				return;
			}

			if (clientConnection.lobbyId === null) {
				sendError("NOT_IN_LOBBY");
				return;
			}

			const lobby = lobbies.get(clientConnection.lobbyId);

			if (lobby === undefined) return;

			if (lobby.status === "open")
				leaveLobby(lobby, playerId, clientConnection);

			return;
		} else if (isStartRaceMessage(message)) {
			if (clientConnection.name === null) {
				sendError("NOT_IDENTIFIED");
				return;
			}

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
				},
				sendError,
			);
		} else if (isInputMessage(message)) {
			if (clientConnection.name === null) {
				sendError("NOT_IDENTIFIED");
				return;
			}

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
		}
	});

	socket.on("close", () => {
		clients.delete(playerId);

		for (const l of lobbies.values()) {
			if (
				clientConnection.lobbyId !== null &&
				clientConnection.lobbyId === l.id &&
				l.status === "open"
			)
				leaveLobby(l, playerId, clientConnection);
		}

		tryEngine(
			myGame.id,
			() => {
				engine.leaveGame(myGame, playerId, performance.now());
			},
			(code) =>
				console.error(`[game ${myGame.id}] leave refused: ${code}`),
		);
		broadcastGame(myGame);
	});
};

const start = async () => {
	try {
		app.get("/ws", { websocket: true }, onConnection);

		await app.listen({ port: 3000 });
		console.log("server started");
	} catch (err) {
		console.error(err);
		process.exit(1);
	}
};

start();

setInterval(() => {
	const now = performance.now();
	for (const g of games.values()) {
		tryEngine(
			g.id,
			() => engine.updateGame(g, now),
			() => {},
		);
		broadcastGame(g);
		logState(g);
		if (g.status === "finished") {
			games.delete(g.id);
			lastLogged.delete(g.id);
			game = engine.createGame(ONLINE_LIMITS);
			games.set(game.id, game);

		}
	}
}, TICK_MS);

// Last logged "signature" of each game: we only log when it changes.
const lastLogged = new Map<string, string>();

function shortId(id: string): string {
	return id.slice(0, 8);
}

function describePlayer(game: Game, p: Player): string {
	const label = `${shortId(p.id)} ${p.status}`;
	if (
		p.status === "finished" &&
		p.finishedAt !== null &&
		game.startedAt !== null
	) {
		const seconds = (p.finishedAt - game.startedAt) / 1000;
		return `${label} in ${seconds.toFixed(2)}s`;
	}
	return `${label} at ${p.position}/${game.finishDistance}`;
}

// One line per meaningful change: game status, players joining/leaving,
// or a player finishing / abandoning / being marked dnf.
function logState(game: Game): void {
	const signature =
		game.status +
		"|" +
		game.players.map((p) => `${p.id}:${p.status}:${p.rank}`).join(",");
	if (lastLogged.get(game.id) === signature) return;
	lastLogged.set(game.id, signature);

	let line =
		`[game ${shortId(game.id)}] ${game.status}` +
		` (${game.players.length} players)`;
	if (game.players.length > 0)
		line += `: ${game.players.map((p) => describePlayer(game, p)).join(", ")}`;
	if (game.winnerId !== null) line += ` | winner ${shortId(game.winnerId)}`;
	const ranked = game.players
		.filter((p) => p.rank !== null)
		.sort((a, b) => (a.rank as number) - (b.rank as number));
	if (ranked.length > 0)
		line +=
			" | ranking " +
			ranked.map((p) => `${p.rank}. ${shortId(p.id)}`).join(", ");
	console.log(line);
}
