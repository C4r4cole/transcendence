import { randomUUID } from "node:crypto";
import type {
	Game,
	GameErrorCode,
	Key,
	Player,
	PlayerLimits,
} from "../../../shared/types.js";
import {
	BLOCK_MS,
	COUNTDOWN_MS,
	FINISH_DISTANCE,
	RACE_TIMEOUT_MS,
} from "./constants.js";

export class GameError extends Error {
	readonly code: GameErrorCode;

	constructor(code: GameErrorCode, message?: string) {
		super(message ?? code);
		this.name = "GameError";
		this.code = code;
	}
}

export function createGame(playerLimits: PlayerLimits): Game {
	const { min, max } = playerLimits;
	if (
		!Number.isInteger(min) ||
		!Number.isInteger(max) ||
		min < 1 ||
		min > max
	)
		throw new RangeError(`invalid player limits: min=${min}, max=${max}`);

	return {
		id: randomUUID(),
		players: [],
		status: "waiting",
		finishDistance: FINISH_DISTANCE,
		countdownEndsAt: null,
		startedAt: null,
		winnerId: null,
		raceEndsAt: null,
		playerLimits: { min, max },
	};
}

export function addPlayer(game: Game, playerId: string): Player {
	const existing = findPlayer(game, playerId);
	if (existing) return existing;

	if (game.status !== "waiting") throw new GameError("GAME_NOT_WAITING");
	if (game.players.length >= game.playerLimits.max)
		throw new GameError("GAME_FULL");

	const player: Player = {
		id: playerId,
		position: 0,
		lastKey: null,
		blockedUntil: 0,
		status: "active",
		finishedAt: null,
		rank: null,
	};
	game.players.push(player);
	return player;
}

export function startGame(game: Game, now: number): Game {
	if (game.status !== "waiting") throw new GameError("GAME_NOT_WAITING");
	if (game.players.length < game.playerLimits.min)
		throw new GameError("NOT_ENOUGH_PLAYERS");

	game.status = "countdown";
	game.countdownEndsAt = now + COUNTDOWN_MS;
	game.raceEndsAt = game.countdownEndsAt + RACE_TIMEOUT_MS;
	return game;
}

export function handleInput(
	game: Game,
	playerId: string,
	key: Key,
	now: number,
): Player {
	const player = findPlayer(game, playerId);
	if (!player) throw new GameError("UNKNOWN_PLAYER");

	advance(game, now);
	if (
		game.status !== "running" ||
		player.status !== "active" ||
		now < player.blockedUntil
	) {
		return player;
	}

	if (player.lastKey !== key) {
		player.position++;
		player.lastKey = key;
	} else {
		player.blockedUntil = now + BLOCK_MS;
		player.lastKey = null;
	}

	if (player.position >= game.finishDistance) {
		finishPlayer(game, player, now);
		checkRaceEnd(game, now);
	}
	return player;
}

export function updateGame(game: Game, now: number): Game {
	advance(game, now);
	return game;
}

export function abandonPlayer(
	game: Game,
	playerId: string,
	now: number,
): Player {
	const player = findPlayer(game, playerId);
	if (!player) throw new GameError("UNKNOWN_PLAYER");

	advance(game, now);
	if (game.status !== "finished" && player.status === "active") {
		player.status = "abandoned";
		checkRaceEnd(game, now);
	}
	return player;
}

export function leaveGame(game: Game, playerId: string, now: number): void {
	const index = game.players.findIndex((p) => p.id === playerId);
	if (index === -1) throw new GameError("UNKNOWN_PLAYER");

	if (game.status === "waiting") {
		game.players.splice(index, 1);
		return;
	}
	abandonPlayer(game, playerId, now);
}

function advance(game: Game, now: number): void {
	if (
		game.status === "countdown" &&
		game.countdownEndsAt !== null &&
		now >= game.countdownEndsAt
	) {
		game.status = "running";
		game.startedAt = game.countdownEndsAt;
	}

	checkRaceEnd(game, now);
}

function finishPlayer(game: Game, player: Player, now: number): void {
	player.finishedAt = now;
	player.status = "finished";
	player.rank = getNextRank(game);
	if (player.rank === 1) game.winnerId = player.id;
}

function getNextRank(game: Game): number {
	let maxRank = 0;

	for (const p of game.players) {
		if (p.rank !== null && p.rank > maxRank) maxRank = p.rank;
	}
	return maxRank + 1;
}

function checkRaceEnd(game: Game, now: number): void {
	if (game.status !== "running") return;

	// if timeout is passed
	if (game.raceEndsAt !== null && now >= game.raceEndsAt) {
		for (const p of game.players) {
			if (p.status === "active") p.status = "dnf";
		}
		game.status = "finished";
	}

	const actives = game.players.filter((p) => p.status === "active");
	if (
		actives.length === 0 ||
		(game.players.length > 1 && actives.length === 1)
	) {
		game.status = "finished";
		if (actives.length === 1) {
			// Nobody finished: the last runner wins by forfeit and stays "active".
			if (game.winnerId === null) game.winnerId = actives[0].id;
			else actives[0].status = "dnf";
		}
	}
}

function findPlayer(game: Game, playerId: string): Player | undefined {
	return game.players.find((p) => p.id === playerId);
}
