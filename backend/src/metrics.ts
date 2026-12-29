import { Gauge, register } from "@prometheus-io/client";
import type { FastifyInstance } from "fastify";

export function registerMetrics(
	app: FastifyInstance,
	getConnectionCount: () => number,
): void {
	new Gauge({
		name: "transcendence_websocket_connections",
		help: "Number of open WebSocket connections",
		collect() {
			this.set(getConnectionCount());
		},
	});

	app.get("/metrics", async (_request, reply) => {
		reply.type(register.contentType);
		return register.metrics();
	});
}
