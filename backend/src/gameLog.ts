import type { Game, Player } from "../../shared/types.js";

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

export function forgetGame(gameId: string) {
	lastLogged.delete(gameId);
}

// One line per meaningful change: game status, players joining/leaving,
// or a player finishing / abandoning / being marked dnf.
export function logState(game: Game): void {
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
