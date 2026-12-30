import { randomUUID } from "node:crypto";
import type { WebSocket } from "ws";
import type { ErrorCode } from "../../../shared/types.js";
import { handleInput } from "../game/engine.js";
import {
	createLobby,
	findGameOf,
	findLobbyOf,
	joinLobby,
	leaveLobby,
	startRace,
} from "../lobby/manager.js";
import { tryAction } from "../tryAction.js";
import { broadcastLobbyUpdate, send, sendLobbyList } from "./broadcast.js";
import { type ClientConnection, clients, isNameTaken } from "./clients.js";
import { isValidName, parseClientMessage } from "./messages.js";

export function onConnection(socket: WebSocket) {
	const playerId = randomUUID();
	const client: ClientConnection = { socket, name: null };
	clients.set(playerId, client);

	console.log("Clients connected:", clients.size);

	const sendError = (code: ErrorCode) =>
		send(socket, { type: "error", code });

	socket.on("message", (raw) => {
		const message = parseClientMessage(raw);
		if (message === null) {
			sendError("INVALID_MESSAGE");
			return;
		}

		if (message.type === "hello") {
			const refusal = identify(client, message.name);
			if (refusal !== null) {
				sendError(refusal);
				return;
			}
			send(socket, { type: "welcome", playerId, name: message.name });
			sendLobbyList(socket);
			return;
		}

		const name = client.name;
		if (name === null) {
			sendError("NOT_IDENTIFIED");
			return;
		}

		switch (message.type) {
			case "listLobbies": {
				sendLobbyList(socket);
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
					handleInput(game, playerId, message.key, performance.now());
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
}

// Gives its name to a connection. Returns why it was refused, or null.
function identify(client: ClientConnection, name: string): ErrorCode | null {
	if (client.name !== null) return "ALREADY_IDENTIFIED";
	if (!isValidName(name)) return "INVALID_NAME";
	if (isNameTaken(name)) return "NAME_TAKEN";

	client.name = name;
	return null;
}
