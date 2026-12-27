import { createSocket } from "node:dgram";

import type { Endpoint } from "./settings.ts";

export type Method = "Bat.GetStatus" | "ES.GetMode";
export type Result = Record<string, unknown>;

export type RequestOptions = {
	signal?: AbortSignal;
	timeoutMs?: number;
	/** Local UDP port; defaults to the station port, which the station is known to answer. */
	localPort?: number;
};

export type Request = (endpoint: Endpoint, method: Method, options?: RequestOptions) => Promise<Result>;

/** The station answered, but with an error: the connection itself works. */
export class ApiError extends Error {}

let nextId = 1;

/**
 * Sends one JSON-RPC request over UDP. A new socket is used for every request, so network
 * errors (sleeping PC, Wi-Fi reconnect, station reboot) never leave a broken socket behind.
 */
export const request: Request = (endpoint, method, { signal, timeoutMs = 5000, localPort = endpoint.port } = {}) =>
	new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(new Error("Aborted"));
			return;
		}

		const id = nextId++;
		const socket = createSocket({ type: "udp4", reuseAddr: true });
		let done = false;

		const finish = (error: Error | undefined, result?: Result): void => {
			if (done) {
				return;
			}
			done = true;
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			socket.close();
			if (error) {
				reject(error);
			} else {
				resolve(result!);
			}
		};

		const onAbort = (): void => finish(new Error("Aborted"));
		const timer = setTimeout(() => finish(new Error(`${method} timed out`)), timeoutMs);
		signal?.addEventListener("abort", onAbort);

		socket.on("error", (error) => finish(error));
		socket.on("message", (data, remote) => {
			if (remote.address !== endpoint.host) {
				return;
			}

			let message: { id?: unknown; result?: unknown; error?: unknown };
			try {
				message = JSON.parse(data.toString("utf8"));
			} catch {
				return;
			}

			if (message?.id !== id) {
				return;
			}
			if (typeof message.result === "object" && message.result !== null) {
				finish(undefined, message.result as Result);
			} else if (message.error !== undefined) {
				finish(new ApiError(`${method} failed: ${JSON.stringify(message.error)}`));
			}
		});

		socket.bind(localPort, () => {
			if (done) {
				return;
			}
			const payload = JSON.stringify({ id, method, params: { id: 0 } });
			socket.send(payload, endpoint.port, endpoint.host, (error) => {
				if (error) {
					finish(error);
				}
			});
		});
	});
