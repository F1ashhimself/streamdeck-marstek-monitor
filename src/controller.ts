import type { Request } from "./marstek-client.ts";
import type { ReadGridVoltage } from "./modbus.ts";
import { Poller, type Snapshot } from "./poller.ts";
import { DIAL_SIZE, KEY_SIZE, renderSvg, toDataUri } from "./render.ts";
import { parseSettings, parseTitle, type Config, type GlobalSettings } from "./settings.ts";

/** A visible key or dial on the Stream Deck. */
export type Surface = {
	id: string;
	kind: "key" | "dial";
	show: (image: string) => Promise<void> | void;
};

type Entry = Surface & { title: string };

/** Shares one poller and the global settings between all visible keys and dials. */
export class Controller {
	#surfaces = new Map<string, Entry>();
	#config: Config = parseSettings({});
	#poller: Poller;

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
		const entry: Entry = { ...surface, title: parseTitle(undefined) };
		this.#surfaces.set(surface.id, entry);
		this.#poller.start();
		this.#render(entry, this.#poller.snapshot);
	}

	remove(id: string): void {
		this.#surfaces.delete(id);
		if (this.#surfaces.size === 0) {
			this.#poller.stop();
		}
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
	}

	#render(surface: Entry, snapshot: Snapshot): void {
		const size = surface.kind === "dial" ? DIAL_SIZE : KEY_SIZE;
		const image = toDataUri(renderSvg(surface.title, snapshot, size));
		// The action may disappear while the image is being sent.
		void Promise.resolve(surface.show(image)).catch(() => {});
	}
}
