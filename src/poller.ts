import { ApiError, type Method, type Request, type Result } from "./marstek-client.ts";
import type { ReadGridVoltage } from "./modbus.ts";
import { powerStatus } from "./runtime.ts";
import type { Endpoint } from "./settings.ts";

export const POLL_INTERVAL_MS = 10_000;
/** Used instead while requests are failing. */
export const RETRY_INTERVAL_MS = 5000;
export const MAX_FAILURES = 3;
/** The charge is kept this long while the station answers other requests. */
export const MAX_STALE_BATTERY = 10;
/** The station drops many requests, so each one is repeated before it counts as failed. */
export const ATTEMPTS = 3;
/** Answers arrive within a second or not at all. */
const TIMEOUT_MS = 3000;
/** The station often ignores a request that immediately follows the previous one. */
export const REQUEST_GAP_MS = 3000;
/** Without mains power the station still reports a small residual voltage (about 10 V). */
const GRID_PRESENT_VOLTS = 80;
const AVERAGE_SAMPLES = 3;

/** `capacity` is the rated capacity in Wh. */
export type Battery = { soc: number; temperature?: number; capacity?: number };
/**
 * Positive power means discharging, negative means charging. `watts` is the net power of both
 * outputs, `ongrid` the grid output alone, `average` the net power over the last readings.
 */
export type Power = { watts: number; ongrid?: number; average?: number };

export type Snapshot =
	| { status: "unconfigured" | "loading" | "offline" }
	/** `grid` is undefined when the station does not tell whether mains power is present. */
	| { status: "online"; battery: Battery; power?: Power; grid?: boolean };

const number = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isFinite(value) ? value : undefined;

export function parseBattery(result: Result): Battery {
	const soc = number(result.soc);
	if (soc === undefined || soc < 0 || soc > 100) {
		throw new Error("Invalid state of charge");
	}
	const capacity = number(result.rated_capacity);
	return { soc, temperature: number(result.bat_temp), capacity: capacity && capacity > 0 ? capacity : undefined };
}

export function parsePower(result: Result): Power {
	const ongrid = number(result.ongrid_power);
	if (ongrid === undefined) {
		throw new Error("Invalid power");
	}
	// The station has no battery power field; its grid and off-grid outputs are the closest value.
	return { watts: ongrid + (number(result.offgrid_power) ?? 0), ongrid };
}

export class Poller {
	#request: Request;
	#readGridVoltage: ReadGridVoltage;
	#onChange: (snapshot: Snapshot) => void;
	#intervalMs: number;
	#gapMs: number;
	#log: (message: string) => void;

	#endpoint?: Endpoint;
	#running = false;
	#timer?: NodeJS.Timeout;
	#abort?: AbortController;
	#lastPollAt = 0;

	#battery?: Battery;
	#power?: Power;
	/** Recent net power readings in the same direction, to steady the time estimate. */
	#samples: number[] = [];
	#grid?: boolean;
	#gridFailures = 0;
	#failures: Record<Method, number> = { "Bat.GetStatus": 0, "ES.GetMode": 0 };
	/** Consecutive polls in which the station answered nothing at all. */
	#silentPolls = 0;

	constructor(
		request: Request,
		readGridVoltage: ReadGridVoltage,
		onChange: (snapshot: Snapshot) => void,
		intervalMs = POLL_INTERVAL_MS,
		gapMs = REQUEST_GAP_MS,
		log: (message: string) => void = () => {},
	) {
		this.#request = request;
		this.#readGridVoltage = readGridVoltage;
		this.#onChange = onChange;
		this.#intervalMs = intervalMs;
		this.#gapMs = gapMs;
		this.#log = log;
	}

	get snapshot(): Snapshot {
		if (!this.#endpoint) {
			return { status: "unconfigured" };
		}
		if (this.#silentPolls >= MAX_FAILURES) {
			return { status: "offline" };
		}
		return this.#battery
			? { status: "online", battery: this.#battery, power: this.#power, grid: this.#grid }
			: { status: "loading" };
	}

	/** Changes the station address; previously received data is discarded. */
	configure(endpoint: Endpoint | undefined, delayMs = 1000): void {
		if (endpoint?.host === this.#endpoint?.host && endpoint?.port === this.#endpoint?.port) {
			return;
		}
		this.#cancel();
		this.#endpoint = endpoint;
		this.#reset();
		this.#onChange(this.snapshot);
		if (this.#running) {
			// The delay coalesces the changes made while the address is being typed.
			this.#schedule(delayMs);
		}
	}

	start(): void {
		if (this.#running) {
			return;
		}
		this.#running = true;

		// Switching pages back and forth must not poll the station more often.
		const wait = this.#lastPollAt + this.#nextDelayMs() - Date.now();
		if (wait <= 0) {
			this.#reset();
		}
		this.#schedule(Math.max(0, wait));
	}

	stop(): void {
		this.#running = false;
		this.#cancel();
	}

	#reset(): void {
		this.#battery = undefined;
		this.#power = undefined;
		this.#samples = [];
		this.#grid = undefined;
		this.#gridFailures = 0;
		this.#lastPollAt = 0;
		this.#failures = { "Bat.GetStatus": 0, "ES.GetMode": 0 };
		this.#silentPolls = 0;
	}

	#cancel(): void {
		clearTimeout(this.#timer);
		this.#abort?.abort();
		this.#abort = undefined;
	}

	#schedule(delayMs: number): void {
		clearTimeout(this.#timer);
		if (this.#endpoint) {
			this.#timer = setTimeout(() => void this.#poll(), delayMs);
		}
	}

	#nextDelayMs(): number {
		const failing = Object.values(this.#failures).some((count) => count > 0);
		return failing ? RETRY_INTERVAL_MS : this.#intervalMs;
	}

	async #poll(): Promise<void> {
		const endpoint = this.#endpoint!;
		const abort = (this.#abort = new AbortController());
		this.#lastPollAt = Date.now();

		let answered = false;
		const heard = (): void => {
			answered = true;
			if (this.#silentPolls >= MAX_FAILURES) {
				this.#log("Station is back online");
			}
			this.#silentPolls = 0;
		};

		const run = async (method: Method, apply: (result: Result) => void): Promise<void> => {
			try {
				const result = await this.#requestWithRetries(endpoint, method, abort.signal);
				if (!abort.signal.aborted) {
					heard();
					apply(result);
					this.#failures[method] = 0;
				}
			} catch (error) {
				if (!abort.signal.aborted) {
					if (error instanceof ApiError) {
						heard();
					}
					this.#failures[method]++;
					this.#log(`${method}: ${error instanceof Error ? error.message : String(error)}`);
				}
			}
			if (!abort.signal.aborted) {
				this.#onChange(this.snapshot);
			}
		};

		await run("Bat.GetStatus", (result) => (this.#battery = parseBattery(result)));
		await this.#pause(abort.signal);
		if (abort.signal.aborted) {
			return;
		}
		await run("ES.GetMode", (result) => (this.#power = this.#averaged(parsePower(result))));
		if (abort.signal.aborted) {
			return;
		}
		this.#expire(answered);
		await this.#pause(abort.signal);
		if (abort.signal.aborted) {
			return;
		}
		await this.#pollGrid(endpoint.host, abort.signal);
		if (!abort.signal.aborted) {
			this.#schedule(this.#nextDelayMs());
		}
	}

	async #requestWithRetries(endpoint: Endpoint, method: Method, signal: AbortSignal): Promise<Result> {
		for (let attempt = 1; ; attempt++) {
			try {
				return await this.#request(endpoint, method, { signal, timeoutMs: TIMEOUT_MS });
			} catch (error) {
				// An error response is an answer, so asking again is pointless.
				if (attempt === ATTEMPTS || signal.aborted || error instanceof ApiError) {
					throw error;
				}
				await this.#pause(signal);
				if (signal.aborted) {
					throw error;
				}
			}
		}
	}

	#averaged(power: Power): Power {
		const previous = this.#samples.at(-1);
		if (previous !== undefined && powerStatus(previous) !== powerStatus(power.watts)) {
			this.#samples = [];
		}
		this.#samples = [...this.#samples, power.watts].slice(-AVERAGE_SAMPLES);
		const average = this.#samples.reduce((sum, watts) => sum + watts, 0) / this.#samples.length;
		return { ...power, average };
	}

	/** Drops outdated data and counts the polls without any answer. */
	#expire(answered: boolean): void {
		if (!answered && ++this.#silentPolls === MAX_FAILURES) {
			this.#log("Station is offline: no answer to any request");
			this.#battery = undefined;
			this.#power = undefined;
			this.#samples = [];
		}
		if (this.#failures["Bat.GetStatus"] >= MAX_STALE_BATTERY) {
			this.#battery = undefined;
		}
		if (this.#failures["ES.GetMode"] >= MAX_FAILURES) {
			this.#power = undefined;
			this.#samples = [];
		}
		this.#onChange(this.snapshot);
	}

	/** Modbus is optional: its failures only hide the grid indicator. */
	async #pollGrid(host: string, signal: AbortSignal): Promise<void> {
		try {
			const volts = await this.#readGridVoltage(host, { signal });
			if (signal.aborted) {
				return;
			}
			this.#grid = volts >= GRID_PRESENT_VOLTS;
			this.#gridFailures = 0;
		} catch {
			if (signal.aborted) {
				return;
			}
			if (++this.#gridFailures >= MAX_FAILURES) {
				this.#grid = undefined;
			}
		}
		this.#onChange(this.snapshot);
	}

	#pause(signal: AbortSignal): Promise<void> | void {
		if (this.#gapMs > 0 && !signal.aborted) {
			return new Promise((resolve) => {
				const done = (): void => {
					clearTimeout(timer);
					signal.removeEventListener("abort", done);
					resolve();
				};
				const timer = setTimeout(done, this.#gapMs);
				signal.addEventListener("abort", done);
			});
		}
	}
}
