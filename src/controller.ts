import type { Request } from "./marstek-client.ts";
import type { ReadGridVoltage } from "./modbus.ts";
import { Poller, type Snapshot } from "./poller.ts";
import { DIAL_SIZE, KEY_SIZE, renderSvg, toDataUri, type Screen } from "./render.ts";
import { parseSettings, parseTitle, type Config, type GlobalSettings } from "./settings.ts";

/** A visible key or dial on the Stream Deck. */
export type Surface = {
	id: string;
	kind: "key" | "dial";
	show: (image: string) => Promise<void> | void;
};

type Entry = Surface & { title: string; screen: Screen; back?: NodeJS.Timeout; image?: string };

export const FRAME_MS = 200;
/** The waves repeat after this many frames. */
const WAVE_FRAMES = 24;
export const RUNTIME_SCREEN_MS = 10_000;

/** Shares one poller and the global settings between all visible keys and dials. */
export class Controller {
	#surfaces = new Map<string, Entry>();
	#config: Config = parseSettings({});
	#poller: Poller;
	#animation?: NodeJS.Timeout;
	#frame = 0;

	constructor(request: Request, readGridVoltage: ReadGridVoltage, log?: (message: string) => void) {
		this.#poller = new Poller(
			request,
			readGridVoltage,
			(snapshot) => this.#renderAll(snapshot),
			undefined,
			undefined,
			log,
		);
	}

	configure(settings: GlobalSettings): void {
		this.#config = parseSettings(settings);
		this.#poller.configure(this.#config.endpoint);
		this.#renderAll(this.#poller.snapshot);
	}

	add(surface: Surface): void {
		const entry: Entry = { ...surface, title: parseTitle(undefined), screen: "main" };
		this.#surfaces.set(surface.id, entry);
		this.#poller.start();
		this.#render(entry, this.#poller.snapshot);
		this.#animate(this.#poller.snapshot);
	}

	remove(id: string): void {
		clearTimeout(this.#surfaces.get(id)?.back);
		this.#surfaces.delete(id);
		if (this.#surfaces.size === 0) {
			this.#poller.stop();
		}
		this.#animate(this.#poller.snapshot);
	}

	/** Switches between the main and the runtime screen; the latter closes by itself. */
	toggle(id: string): void {
		const surface = this.#surfaces.get(id);
		const snapshot = this.#poller.snapshot;
		if (!surface || (surface.screen === "main" && snapshot.status !== "online")) {
			return;
		}
		clearTimeout(surface.back);
		surface.screen = surface.screen === "main" ? "runtime" : "main";
		if (surface.screen === "runtime") {
			surface.back = setTimeout(() => this.toggle(id), RUNTIME_SCREEN_MS);
		}
		this.#render(surface, snapshot);
		this.#animate(snapshot);
	}

	rename(id: string, title: string): void {
		const surface = this.#surfaces.get(id);
		if (surface) {
			surface.title = parseTitle(title);
			this.#render(surface, this.#poller.snapshot);
		}
	}

	#renderAll(snapshot: Snapshot): void {
		for (const surface of this.#surfaces.values()) {
			this.#render(surface, snapshot);
		}
		this.#animate(snapshot);
	}

	/** Runs the waves only while some surface shows them. */
	#animate(snapshot: Snapshot): void {
		const visible =
			snapshot.status === "online" && [...this.#surfaces.values()].some((surface) => surface.screen === "main");
		if (!visible) {
			clearInterval(this.#animation);
			this.#animation = undefined;
			return;
		}
		this.#animation ??= setInterval(() => {
			this.#frame = (this.#frame + 1) % WAVE_FRAMES;
			const current = this.#poller.snapshot;
			for (const surface of this.#surfaces.values()) {
				this.#render(surface, current);
			}
		}, FRAME_MS);
	}

	#render(surface: Entry, snapshot: Snapshot): void {
		const size = surface.kind === "dial" ? DIAL_SIZE : KEY_SIZE;
		const view = {
			screen: surface.screen,
			phase: (this.#frame / WAVE_FRAMES) * 2 * Math.PI,
			reserve: this.#config.reserve,
		};
		const image = toDataUri(renderSvg(surface.title, snapshot, size, view));
		if (image === surface.image) {
			return;
		}
		surface.image = image;
		// The action may disappear while the image is being sent.
		void Promise.resolve(surface.show(image)).catch(() => {});
	}
}
