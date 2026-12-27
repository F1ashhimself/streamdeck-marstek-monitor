import { isIPv4 } from "node:net";

export const DEFAULT_TITLE = "Marstek battery";
export const DEFAULT_PORT = 30000;
/** Charge, in percent, below which the battery stops discharging. */
export const DEFAULT_RESERVE = 12;

export type GlobalSettings = {
	host?: string;
	port?: string | number;
	reserve?: string | number;
};

export type Endpoint = { host: string; port: number };

export type Config = {
	/** Undefined until a valid IP address and port are entered. */
	endpoint?: Endpoint;
	reserve: number;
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
	const reserveText = String(settings.reserve ?? "").trim();
	const reserve = reserveText === "" ? DEFAULT_RESERVE : Number(reserveText);

	return {
		endpoint: valid ? { host, port } : undefined,
		reserve: reserve >= 0 && reserve < 100 ? reserve : DEFAULT_RESERVE,
	};
}
