import { useEffect, useState } from "react";
import type { Game, ServerMessage } from "../../shared/types";

type PageName = "MainPage" | "GamePage" | "LobbyPage";

function App() {
	const [myId, setMyId] = useState<string | null>(null);
	const [game, setGame] = useState<Game | null>(null);
	const [curPage, setPage] = useState<PageName>("MainPage");

	useEffect(() => {
		const socket = new WebSocket("ws://localhost:3000/ws");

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

	let content: React.JSX.Element;
	switch (curPage) {
		case "MainPage":
			content = <MainPage setPage={setPage} />;
			break;
		case "GamePage":
			content = <GamePage setPage={setPage} />;
			break;
		default:
			content = <MainPage setPage={setPage} />;
			break;
	}

	return <div>{content}</div>;
}

function MainPage({ setPage }: { setPage: (pageName: PageName) => void }) {
	function handleClick() {
		setPage("GamePage");
	}
	return (
		<div>
			<h1>Welcome to 42km, our wonderfull game !!!</h1>
			<MyButton text="Game" onClick={handleClick} />
		</div>
	);
}

function GamePage({
	setPage,
	game,
}: {
	setPage: (pageName: PageName) => void;
	game: Game;
}) {
	function handleClick() {
		setPage("MainPage");
	}
	return (
		<div>
			<h1>3...2...1...GO!</h1>
			<MyButton text="Exit" onClick={handleClick} />
			{game.players[0] && (
				<DisplayPlayer position={game.players[0]?.position} />
			)}
			{game.players[1] && (
				<DisplayPlayer position={game.players[1]?.position} />
			)}
			{game.players[2] && (
				<DisplayPlayer position={game.players[2]?.position} />
			)}
			{game.players[3] && (
				<DisplayPlayer position={game.players[3]?.position} />
			)}
		</div>
	);
}

function MyButton({ text, onClick }: { text: string; onClick: () => void }) {
	return (
		<button type="button" onClick={onClick}>
			{text}
		</button>
	);
}

function DisplayPlayer({position}: {position: number}) {
	let string = "0";
	for (position; position > 0; position--) {
		string = ` ${string}`;
	}
	return <div>{string}</div>;
}

export default App;
