import { randomUUID } from "node:crypto";
import type { RawData, WebSocket } from "ws";
import type {
	ClientMessage,
	ErrorCode,
	HelloMessage,
	Key,
} from "../../../shared/types.js";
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
import {
	broadcastLobbyUpdate,
	send,
	sendError,
	sendLobbyList,
} from "./broadcast.js";
import {
	type ClientConnection,
	clients,
	type IdentifiedClient,
	isIdentified,
	isNameTaken,
} from "./clients.js";
import { isValidName, parseClientMessage } from "./messages.js";

export function onConnection(socket: WebSocket) {
	const client: ClientConnection = { id: randomUUID(), socket, name: null };
	clients.set(client.id, client);

	console.log("Clients connected:", clients.size);

	socket.on("message", (raw) => onMessage(client, raw));
	socket.on("close", () => onClose(client));
}

function onMessage(client: ClientConnection, raw: RawData) {
	const message = parseClientMessage(raw);
	if (message === null) {
		sendError(client, "INVALID_MESSAGE");
		return;
	}

	if (message.type === "hello") {
		handleHello(client, message.name);
		return;
	}

	if (!isIdentified(client)) {
		sendError(client, "NOT_IDENTIFIED");
		return;
	}
	handleRequest(client, message);
}

function onClose(client: ClientConnection) {
	clients.delete(client.id);

	// Same effect as leaving. Not being in a lobby is fine here.
	tryAction(
		() => broadcastLobbyUpdate(leaveLobby(client.id, performance.now())),
		() => {},
	);
}

function handleHello(client: ClientConnection, name: string) {
	const refusal = identify(client, name);
	if (refusal !== null) {
		sendError(client, refusal);
		return;
	}
	send(client, { type: "welcome", playerId: client.id, name });
	sendLobbyList(client);
}

// Gives its name to a connection. Returns why it was refused, or null.
function identify(client: ClientConnection, name: string): ErrorCode | null {
	if (client.name !== null) return "ALREADY_IDENTIFIED";
	if (!isValidName(name)) return "INVALID_NAME";
	if (isNameTaken(name)) return "NAME_TAKEN";

	client.name = name;
	return null;
}

// Every message except "hello", which is the only one allowed before being
// identified. Refusals thrown by the manager or the engine go to the client.
function handleRequest(
	client: IdentifiedClient,
	message: Exclude<ClientMessage, HelloMessage>,
) {
	const { id, name } = client;

	tryAction(
		() => {
			switch (message.type) {
				case "listLobbies":
					sendLobbyList(client);
					return;
				case "createLobby": {
					const lobby = createLobby({ id, name });
					broadcastLobbyUpdate({ lobby, closed: false });
					return;
				}
				case "joinLobby": {
					const lobby = joinLobby(message.lobbyId, { id, name });
					broadcastLobbyUpdate({ lobby, closed: false });
					return;
				}
				case "leaveLobby":
					broadcastLobbyUpdate(leaveLobby(id, performance.now()));
					return;
				case "startRace": {
					const lobby = startRace(id, performance.now());
					broadcastLobbyUpdate({ lobby, closed: false });
					return;
				}
				case "input":
					handleRaceInput(id, message.key);
					return;
				default:
					message satisfies never;
			}
		},
		(code) => sendError(client, code),
	);
}

// Outside a race, inputs are ignored (contract §7.1).
function handleRaceInput(playerId: string, key: Key) {
	const lobby = findLobbyOf(playerId);
	const game = lobby && findGameOf(lobby);
	if (game === undefined) return;

	handleInput(game, playerId, key, performance.now());
}
