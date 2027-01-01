import fastifyWebsocket from "@fastify/websocket";
import Fastify from "fastify";
import { updateGame } from "./game/engine.js";
import { forgetGame, logState } from "./gameLog.js";
import { findGameOf, finishRace, lobbies } from "./lobby/manager.js";
import { tryAction } from "./tryAction.js";
import { broadcastGame, broadcastLobbyUpdate } from "./websocket/broadcast.js";
import { onConnection } from "./websocket/connection.js";

const TICK_MS = 50;

const app = Fastify();

await app.register(fastifyWebsocket);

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
			() => updateGame(game, now),
			() => {},
		);
		broadcastGame(game, l);
		logState(game);
		if (game.status !== "finished") continue;

		forgetGame(game.id);
		broadcastLobbyUpdate(finishRace(l));
	}
}, TICK_MS);
