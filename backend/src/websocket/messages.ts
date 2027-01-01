import type { RawData } from "ws";
import type {
	ClientMessage,
	CreateLobbyMessage,
	HelloMessage,
	InputMessage,
	JoinLobbyMessage,
	LeaveLobbyMessage,
	ListLobbiesMessage,
	StartRaceMessage,
} from "../../../shared/types.js";

export function parseClientMessage(raw: RawData): ClientMessage | null {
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

export function isValidName(value: string): boolean {
	const regex = /^[a-zA-Z0-9_-]{3,16}$/;
	return regex.test(value);
}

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
