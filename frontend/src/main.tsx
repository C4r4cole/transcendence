import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";

const rootElement = document.getElementById("root");
if (rootElement === null) {
	throw new Error('Missing React mount element with ID "root".');
}

createRoot(rootElement).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
