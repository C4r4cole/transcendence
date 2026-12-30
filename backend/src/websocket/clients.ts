import type { WebSocket } from "ws";

export type ClientConnection = {
	id: string; // player id
	socket: WebSocket;
	name: string | null; // null until "hello"
};

// A client whose "hello" was accepted.
export type IdentifiedClient = ClientConnection & { name: string };

// Every open connection, by player id.
export const clients = new Map<string, ClientConnection>();

export function isIdentified(
	client: ClientConnection,
): client is IdentifiedClient {
	return client.name !== null;
}

export function isNameTaken(name: string): boolean {
	for (const c of clients.values()) {
		if (c.name === name) return true;
	}
	return false;
}
