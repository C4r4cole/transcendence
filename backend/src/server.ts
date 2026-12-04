import Fastify from "fastify";
import fastifyWebsocket from "@fastify/websocket";
import type { WebSocket, RawData } from "ws";
import type {
	Key, GameStatus, GameErrorCode,
	Game, Player,
	InputMessage
} from "../../shared/types.js";
import * as engine from "./game/engine.js"
import { randomUUID } from "crypto";

const TICK_MS = 50;

const app = Fastify();

await app.register(fastifyWebsocket);

const clients = new Map<string, WebSocket>();

const games = new Map<string, Game>();
let game = engine.createGame();
games.set(game.id, game);

function isInputMessage(value: unknown): value is InputMessage {
	if (value === null || typeof value !== "object")
		return false;

	if (!("type" in value) || !("key" in value))
		return false;

	if (value.type !== "input")
		return false;
	if (value.key !== "left" && value.key !== "right")
		return false;

	return true;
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

function broadcast(game: Game) {
	const msg = JSON.stringify({ type: "state", game });
	for (const p of game.players)
		clients.get(p.id)?.send(msg);
}

const onConnection = (socket: WebSocket) => {
	const playerId = randomUUID();
	const myGame = game;

	clients.set(playerId, socket);
	socket.send(JSON.stringify({ type: "welcome", playerId }));

	console.log("Clients connected:", clients.size);

	tryEngine(
		myGame.id,
		() => {
			engine.addPlayer(myGame, playerId);
			if (myGame.players.length >= 2) {
				engine.startGame(myGame, performance.now());
			}
		},
		(code) => socket.send(JSON.stringify({ type: "error", code })),
	);
		broadcast(myGame);

	socket.on("message", (raw) => {
		let message: unknown;
		try {
			message = JSON.parse(raw.toString());
		} catch {
			return;
		}

		if (!isInputMessage(message)) {
			console.error("ERROR: Invalid message");
			return;
		}

		tryEngine(
			myGame.id,
			() => {
				engine.handleInput(myGame, playerId,
					message.key, performance.now()
				);
			},
			(code) => socket.send(JSON.stringify({ type: "error", code })),
		);
		broadcast(myGame);

		logState(myGame);
	});
	socket.on("close", () => {
		clients.delete(playerId);
		tryEngine(
			myGame.id,
			() => { engine.leaveGame(myGame, playerId, performance.now()) },
			(code) => console.error(`[game ${myGame.id}] leave refused: ${code}`),
		);
		broadcast(myGame);
	});
}

const start = async () => {
	try {
		app.get("/ws", { websocket: true }, onConnection)

		await app.listen({ port: 3000 });
		console.log("server started");
	}
	catch (err) {
		console.error(err);
		process.exit(1);
	}
};

start();

setInterval(() => {
	const now = performance.now();
	for (const g of games.values()) {
		tryEngine(g.id, () => engine.updateGame(g, now), () => { })
		if (g.status === "running" || g.status === "countdown")
			broadcast(g);
		if (g.status === "finished") {
			games.delete(g.id);
			game = engine.createGame();
			games.set(game.id, game);
		}
	}
}, TICK_MS);

function logState(game: Game): void {
	console.log("Game status:" + game.status);
	console.log("started at:" + game.startedAt);
	if (game.winnerId !== null)
		console.log("winner Id:" + game.winnerId);
	console.log("countdown ends at:" + game.countdownEndsAt);

	for (const p of game.players) {
		console.log("Player Id:" + p.id);
		console.log("status:" + p.status);
		console.log("position:" + p.position);
		console.log("last key:" + p.lastKey);
		console.log("blocked until:" + p.blockedUntil);
		console.log("finished at:" + p.finishedAt);
	}
}
