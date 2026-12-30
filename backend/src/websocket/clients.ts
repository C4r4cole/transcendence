import type { WebSocket } from "ws";

export type ClientConnection = {
	socket: WebSocket;
	name: string | null; // null until "hello"
};

// Every open connection, by player id.
export const clients = new Map<string, ClientConnection>();

export function isNameTaken(name: string): boolean {
	for (const c of clients.values()) {
		if (c.name === name) return true;
	}
	return false;
}
