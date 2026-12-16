// Shared types between backend and frontend.

// ─── Game (contract §2) ──────────────────────────────────────────────

export type Key = "left" | "right";

export type GameStatus = "waiting" | "countdown" | "running" | "finished";

export type PlayerStatus = "active" | "finished" | "abandoned" | "dnf";

export type GameErrorCode =
	| "GAME_NOT_WAITING"
	| "GAME_FULL"
	| "NOT_ENOUGH_PLAYERS"
	| "UNKNOWN_PLAYER";

export interface Player {
	id: string;
	position: number;
	lastKey: Key | null;
	blockedUntil: number;
	status: PlayerStatus;
	finishedAt: number | null;
	rank: number | null; // 1 beeing the 1st
}

// Number of players allowed in a game (contract §3.1).
export interface PlayerLimits {
	min: number; // players needed to start
	max: number; // players allowed in the game
}

export interface Game {
	id: string;
	players: Player[];
	status: GameStatus;
	finishDistance: number;
	countdownEndsAt: number | null;
	startedAt: number | null;
	raceEndsAt: number | null;
	winnerId: string | null;
	playerLimits: PlayerLimits;
}

// ─── Lobby (contract §6) ─────────────────────────────────────────────

export type LobbyStatus = "open" | "racing";

export interface LobbyMember {
	id: string; // same id as Player.id in the Game
	name: string; // nickname chosen with "hello"
}

export interface Lobby {
	id: string;
	creatorId: string;
	members: LobbyMember[]; // in lobby join order
	status: LobbyStatus;
	gameId: string | null; // current race, null when "open"
}

// Light version sent in the lobby list.
export interface LobbySummary {
	id: string;
	creatorName: string;
	playerCount: number;
	maxPlayers: number;
	status: LobbyStatus;
}

export type LobbyErrorCode =
	| "NOT_IDENTIFIED"
	| "ALREADY_IDENTIFIED"
	| "INVALID_NAME"
	| "NAME_TAKEN"
	| "INVALID_MESSAGE"
	| "ALREADY_IN_LOBBY"
	| "NOT_IN_LOBBY"
	| "LOBBY_NOT_FOUND"
	| "LOBBY_FULL"
	| "LOBBY_RACING"
	| "NOT_CREATOR";

export type ErrorCode = GameErrorCode | LobbyErrorCode;

// ─── Client → server messages (contract §7.1) ────────────────────────

export type ClientMessage =
	| HelloMessage
	| ListLobbiesMessage
	| CreateLobbyMessage
	| JoinLobbyMessage
	| LeaveLobbyMessage
	| StartRaceMessage
	| InputMessage;

export interface HelloMessage {
	type: "hello";
	name: string;
}

export interface ListLobbiesMessage {
	type: "listLobbies";
}

export interface CreateLobbyMessage {
	type: "createLobby";
}

export interface JoinLobbyMessage {
	type: "joinLobby";
	lobbyId: string;
}

export interface LeaveLobbyMessage {
	type: "leaveLobby";
}

export interface StartRaceMessage {
	type: "startRace";
}

export interface InputMessage {
	type: "input";
	key: Key;
}

// ─── Server → client messages (contract §7.2) ────────────────────────

export type ServerMessage =
	| WelcomeMessage
	| LobbyListMessage
	| LobbyStateMessage
	| LobbyClosedMessage
	| StateMessage
	| ErrorMessage;

export interface WelcomeMessage {
	type: "welcome";
	playerId: string;
	name: string;
}

export interface LobbyListMessage {
	type: "lobbyList";
	lobbies: LobbySummary[];
}

export interface LobbyStateMessage {
	type: "lobbyState";
	lobby: Lobby;
}

export interface LobbyClosedMessage {
	type: "lobbyClosed";
	lobbyId: string;
	reason: "creatorLeft";
}

export interface StateMessage {
	type: "state";
	game: Game;
}

export interface ErrorMessage {
	type: "error";
	code: ErrorCode;
}
