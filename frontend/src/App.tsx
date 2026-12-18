import { useEffect, useState } from "react";
import type { Game, ServerMessage } from "../../shared/types";

function App() {
	const [myId, setMyId] = useState<string | null>(null);
	const [game, setGame] = useState<Game | null>(null);

	useEffect(() => {
		const wsProtocol =
			window.location.protocol === "https:" ? "wss:" : "ws:";
		const socket = new WebSocket(
			`${wsProtocol}//${window.location.host}/ws`,
		);

		socket.onopen = () => {
			console.log("Connecté au backend !");
		};

		socket.onmessage = (event) => {
			const msg = JSON.parse(event.data) as ServerMessage;
			switch (msg.type) {
				case "welcome":
					setMyId(msg.playerId);
					break;
				case "state":
					setGame(msg.game);
					break;
				case "error":
					console.warn(msg.code);
					break;
			}
		};
		socket.onerror = () => {
			console.error("Erreur WebSocket");
		};

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.repeat) return;
			if (socket.readyState !== WebSocket.OPEN) return;
			if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
				socket.send(JSON.stringify({ type: "input", key: "left" }));
			}
			if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
				socket.send(JSON.stringify({ type: "input", key: "right" }));
			}
		};

		window.addEventListener("keydown", handleKeyDown);

		return () => {
			window.removeEventListener("keydown", handleKeyDown);
			socket.close();
		};
	}, []);

	const me = game?.players.find((p) => p.id === myId);
	return (
		<main>
			<h1>42 Choubidoux</h1>
			<p>bidou</p>

			<h2>Position : {me?.position}</h2>
		</main>
	);
}

export default App;
