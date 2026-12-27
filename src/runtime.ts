import type { Battery, Power } from "./poller.ts";

/** Power closer to zero than this counts as idle. */
export const IDLE_WATTS = 5;
/** Venus E 3.0, used when the station does not report its capacity. */
const DEFAULT_CAPACITY_WH = 5120;

export function powerStatus(watts: number): "Charging" | "Discharging" | "Idle" {
	return Math.abs(watts) < IDLE_WATTS ? "Idle" : watts < 0 ? "Charging" : "Discharging";
}

export type Runtime = { time: string; caption: string };

function formatMinutes(minutes: number): string {
	if (minutes >= 100 * 60) {
		return ">99h";
	}
	const hours = Math.floor(minutes / 60);
	return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** Time until the battery is down to the reserve or full. Conversion losses are ignored. */
export function estimateRuntime(battery: Battery, power: Power | undefined, reserve: number): Runtime {
	if (!power) {
		return { time: "--", caption: "no data" };
	}
	const watts = power.average ?? power.watts;
	const status = powerStatus(watts);
	if (status === "Idle") {
		return { time: "--", caption: "idle" };
	}
	if (status === "Charging" && battery.soc >= 100) {
		return { time: "Full", caption: "" };
	}

	const percent = status === "Charging" ? 100 - battery.soc : Math.max(0, battery.soc - reserve);
	const energy = ((battery.capacity ?? DEFAULT_CAPACITY_WH) * percent) / 100;
	const time = formatMinutes(Math.round((energy / Math.abs(watts)) * 60));
	return { time, caption: status === "Charging" ? "until full" : `left at ${Math.round(watts)}W` };
}
