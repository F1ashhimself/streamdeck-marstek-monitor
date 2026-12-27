import { isIPv4 } from "node:net";

export const DEFAULT_TITLE = "Marstek battery";
export const DEFAULT_PORT = 30000;

export type GlobalSettings = {
	host?: string;
	port?: string | number;
};

export type Endpoint = { host: string; port: number };

export type Config = {
	/** Undefined until a valid IP address and port are entered. */
	endpoint?: Endpoint;
};

/** The Stream Deck title field may be empty or contain line breaks. */
export function parseTitle(title: string | undefined): string {
	return (title ?? "").replace(/\s+/g, " ").trim() || DEFAULT_TITLE;
}

export function parseSettings(settings: GlobalSettings): Config {
	const host = String(settings.host ?? "").trim();
	const portText = String(settings.port ?? "").trim();
	const port = portText === "" ? DEFAULT_PORT : Number(portText);

	const valid = isIPv4(host) && Number.isInteger(port) && port > 0 && port <= 65535;
	return { endpoint: valid ? { host, port } : undefined };
}
