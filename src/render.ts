import type { Snapshot } from "./poller.ts";
import { estimateRuntime, powerStatus } from "./runtime.ts";
import { DEFAULT_RESERVE } from "./settings.ts";

export type Size = { width: number; height: number };
export const KEY_SIZE: Size = { width: 144, height: 144 };
export const DIAL_SIZE: Size = { width: 200, height: 100 };

export type Screen = "main" | "runtime";
/** `phase` moves the waves, in radians. */
export type View = { screen?: Screen; phase?: number; reserve?: number };

/** At this charge and below the liquid turns red. */
const LOW_SOC = 20;

const BACKGROUND = "#1b1236";
const GREEN = "#5dffa0";
const YELLOW = "#ffd84d";
const RED = "#ff4d4f";
const WHITE = "#ffffff";
const GREY = "#a0a4ab";
const LILAC = "#b9a9ea";
const SHADOW = "#12081f";

type Palette = { id: string; top: string; bottom: string; back: string; crest: string; bar: string };
const PURPLE_LIQUID: Palette = {
	id: "liquid",
	top: "#b542e6",
	bottom: "#57189c",
	back: "#8a35c4",
	crest: "#e9a8ff",
	bar: "#d873f5",
};
const RED_LIQUID: Palette = {
	id: "liquid-low",
	top: "#f0454f",
	bottom: "#7c0f1d",
	back: "#b32c3a",
	crest: "#ff9da4",
	bar: RED,
};

const palette = (soc: number): Palette => (soc > LOW_SOC ? PURPLE_LIQUID : RED_LIQUID);

const escape = (text: string): string =>
	text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Shrinks the title to fit the width and truncates it when it is still too long. */
function fitTitle(title: string, width: number): { text: string; size: number } {
	const averageCharWidth = 0.55;
	const size = Math.max(14, Math.min(18, Math.floor((width - 8) / (title.length * averageCharWidth))));
	const max = Math.floor((width - 8) / (size * averageCharWidth));
	const chars = [...title];
	return { text: chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : title, size };
}

const text = (
	x: number,
	y: number,
	size: number,
	color: string,
	value: string,
	weight = 400,
	anchor: "start" | "middle" | "end" = "middle",
): string =>
	`<text x="${x}" y="${y}" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${escape(value)}</text>`;

/** Text over the liquid. Stream Deck has no paint-order or filters, so the shadow is a second copy. */
function shaded(...[x, y, size, color, value, weight, anchor]: Parameters<typeof text>): string {
	const shadow = text(x + 1, y + 1.5, size, SHADOW, value, weight, anchor);
	return shadow.replace("<text ", `<text opacity="0.6" `) + text(x, y, size, color, value, weight, anchor);
}

/** A filled shape with a dark outline, readable on any background. */
const icon = (d: string, color: string): string =>
	`<path d="${d}" fill="none" stroke="${SHADOW}" stroke-width="3" stroke-linejoin="round"/><path d="${d}" fill="${color}"/>`;

/** A plug: white with mains power, red and crossed out without it. 16×18. */
function gridIcon(present: boolean, x: number, y: number): string {
	const color = present ? WHITE : RED;
	let svg = `<g id="grid-${present ? "on" : "off"}" transform="translate(${x} ${y})">`;
	svg += icon("M4 0h2v5H4zM10 0h2v5h-2zM2 5h12v3a6 6 0 0 1-5 5.9V18H7v-4.1A6 6 0 0 1 2 8z", color);
	if (!present) {
		svg += `<path d="M0 17L16 1" stroke="${SHADOW}" stroke-width="5"/><path d="M0 17L16 1" stroke="${WHITE}" stroke-width="2"/>`;
	}
	return `${svg}</g>`;
}

/** An arrow (up while charging) and the power, right aligned at x. */
function powerLabel(watts: number, ongrid: number | undefined, x: number, y: number, size: number): string {
	const status = powerStatus(watts);
	// While charging, show what is drawn from the grid rather than what reaches the battery.
	const shown = status === "Charging" ? Math.max(0, -(ongrid ?? watts)) : Math.abs(watts);
	const value = `${Math.round(shown)} W`;
	const label = shaded(x, y, size, WHITE, value, 700, "end");
	if (status === "Idle") {
		return label;
	}

	// SVG text cannot be measured here: digits are about 0.56 em wide, " W" about 1.2 em.
	const textWidth = ((value.length - 2) * 0.56 + 1.2) * size;
	const up = status === "Charging";
	const d = up ? "M5 0l5 6H7v7H3V6H0z" : "M3 0h4v7h3l-5 6-5-6h3z";
	const arrow = `<g id="arrow-${up ? "up" : "down"}" transform="translate(${x - textWidth - 15} ${y - 12})">${icon(d, up ? GREEN : YELLOW)}</g>`;
	return arrow + label;
}

/** The liquid surface as a path closed along the bottom edge. */
function wave(width: number, height: number, level: number, amplitude: number, phase: number): { line: string; area: string } {
	const length = width * 0.8;
	let line = "";
	for (let x = 0; ; x = Math.min(width, x + 6)) {
		const y = level + amplitude * Math.sin((x / length) * 2 * Math.PI + phase);
		line += `${x ? "L" : "M"}${x} ${y.toFixed(1)}`;
		if (x === width) {
			return { line, area: `${line}V${height}H0Z` };
		}
	}
}

function liquid({ width, height }: Size, soc: number, phase: number): string {
	const colors = palette(soc);
	const amplitude = 4;
	const level = Math.min(height - amplitude, Math.max(amplitude + 1, height * (1 - soc / 100)));
	const back = wave(width, height, level - 2, amplitude, 2 - phase);
	const front = wave(width, height, level + 1, amplitude, phase);
	return (
		`<defs><linearGradient id="${colors.id}" x1="0" y1="0" x2="0" y2="1">` +
		`<stop offset="0" stop-color="${colors.top}"/><stop offset="1" stop-color="${colors.bottom}"/></linearGradient></defs>` +
		`<path d="${back.area}" fill="${colors.back}" opacity="0.7"/>` +
		`<path id="liquid-surface" d="${front.area}" fill="url(#${colors.id})"/>` +
		`<path d="${front.line}" fill="none" stroke="${colors.crest}" stroke-width="1.5" opacity="0.8"/>`
	);
}

/** Shown while there is no charge to draw. */
function statusScreen(title: string, status: "unconfigured" | "loading" | "offline", size: Size): string {
	const dial = size.height < size.width;
	const center = size.width / 2;
	const [value, color, caption] = {
		unconfigured: ["Set IP", YELLOW, "in settings"],
		loading: ["...", GREY, "Connecting"],
		offline: ["Offline", RED, ""],
	}[status] as [string, string, string];
	const header = fitTitle(title, size.width);
	return (
		text(center, dial ? 20 : 34, header.size, GREY, header.text, 600) +
		text(center, dial ? 58 : 84, dial || value.length > 5 ? 32 : 40, color, value, 700) +
		text(center, dial ? 84 : 114, dial ? 14 : 16, GREY, caption)
	);
}

type Online = Extract<Snapshot, { status: "online" }>;

function mainScreen(title: string, { battery, power, grid }: Online, size: Size, phase: number): string {
	const { width, height } = size;
	const dial = height < width;
	const center = width / 2;
	// On a dial the title shares its line with the plug.
	const header = fitTitle(title, dial ? width - 48 : width);

	let svg = liquid(size, battery.soc, phase);
	svg += shaded(center, dial ? 20 : 40, header.size, WHITE, header.text, 700);

	const value = `${Math.round(battery.soc)}`;
	const [valueSize, percentSize, valueY] = dial ? [44, 22, 67] : [52, 26, 93];
	const valueWidth = value.length * valueSize * 0.56;
	const left = center - (valueWidth + percentSize * 0.85) / 2;
	svg += shaded(left + valueWidth, valueY, valueSize, WHITE, value, 700, "end");
	svg += shaded(left + valueWidth + 1, valueY - valueSize * 0.34, percentSize, WHITE, "%", 700, "start");

	if (grid !== undefined) {
		// A key has no room beside the title, so the plug sits under the percent sign.
		const [plugX, plugY] = dial ? [width - 22, 5] : [left + valueWidth + (percentSize * 0.85 - 16) / 2 + 2, valueY - 15];
		svg += gridIcon(grid, plugX, plugY);
	}
	// Inset from the corners, which are rounded off on the physical keys.
	const [inset, y] = dial ? [8, 92] : [14, 130];
	if (battery.temperature !== undefined) {
		svg += shaded(inset, y, 16, WHITE, `${Math.round(battery.temperature)}°C`, 700, "start");
	}
	if (power) {
		svg += powerLabel(power.watts, power.ongrid, width - inset, y, 16);
	}
	return svg;
}

function runtimeScreen({ battery, power }: Online, size: Size, reserve: number): string {
	const { width, height } = size;
	const dial = height < width;
	const center = width / 2;
	const { time, caption } = estimateRuntime(battery, power, reserve);
	const barWidth = dial ? 150 : 108;
	const x = (width - barWidth) / 2;
	const barY = dial ? 84 : 118;
	const fill = Math.max(8, Math.round((barWidth * battery.soc) / 100));

	return (
		text(center, dial ? 20 : 34, 17, WHITE, "RUNTIME", 700) +
		text(center, dial ? 55 : 78, time.length > 6 ? 30 : 34, WHITE, time, 700) +
		text(center, dial ? 74 : 102, 15, LILAC, caption, 600) +
		`<rect x="${x}" y="${barY}" width="${barWidth}" height="8" rx="4" fill="#3b2d68"/>` +
		`<rect id="runtime-bar" x="${x}" y="${barY}" width="${fill}" height="8" rx="4" fill="${palette(battery.soc).bar}"/>`
	);
}

export function renderSvg(title: string, snapshot: Snapshot, size: Size, view: View = {}): string {
	const { screen = "main", phase = 0, reserve = DEFAULT_RESERVE } = view;
	const { width, height } = size;
	const content =
		snapshot.status !== "online"
			? statusScreen(title, snapshot.status, size)
			: screen === "runtime"
				? runtimeScreen(snapshot, size, reserve)
				: mainScreen(title, snapshot, size, phase);
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
		`<rect width="${width}" height="${height}" fill="${BACKGROUND}"/>${content}</svg>`
	);
}

export const toDataUri = (svg: string): string => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
