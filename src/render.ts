import type { Snapshot } from "./poller.ts";

export type Size = { width: number; height: number };
export const KEY_SIZE: Size = { width: 144, height: 144 };
export const DIAL_SIZE: Size = { width: 200, height: 100 };

/** Power closer to zero than this is shown as idle. */
const IDLE_WATTS = 5;

const GREEN = "#3ddc84";
const YELLOW = "#ffc233";
const RED = "#ff4d4f";
const WHITE = "#ffffff";
const GREY = "#a0a4ab";

export function chargeColor(soc: number): string {
	return soc > 50 ? GREEN : soc > 20 ? YELLOW : RED;
}

export function powerStatus(watts: number): "Charging" | "Discharging" | "Idle" {
	return Math.abs(watts) < IDLE_WATTS ? "Idle" : watts < 0 ? "Charging" : "Discharging";
}

type Content = { value: string; color: string; caption: string; level?: number };

function content(snapshot: Snapshot): Content {
	switch (snapshot.status) {
		case "unconfigured":
			return { value: "Set IP", color: YELLOW, caption: "in settings" };
		case "loading":
			return { value: "...", color: GREY, caption: "Connecting" };
		case "offline":
			return { value: "Offline", color: RED, caption: "" };
	}

	const { battery, power } = snapshot;
	return {
		value: `${Math.round(battery.soc)}%`,
		color: chargeColor(battery.soc),
		caption: power ? powerStatus(power.watts) : "",
		level: battery.soc,
	};
}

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

/** A plug: green with mains power, red and crossed out without it. 16×18 before scaling. */
function gridIcon(present: boolean, x: number, y: number, scale: number): string {
	const color = present ? GREEN : RED;
	let svg = `<g id="grid-${present ? "on" : "off"}" transform="translate(${x} ${y}) scale(${scale})">`;
	svg += `<path d="M4 0h2v5H4zM10 0h2v5h-2zM2 5h12v3a6 6 0 0 1-5 5.9V18H7v-4.1A6 6 0 0 1 2 8z" fill="${color}"/>`;
	if (!present) {
		svg += `<path d="M0 17L16 1" stroke="#000000" stroke-width="5"/><path d="M0 17L16 1" stroke="${color}" stroke-width="2"/>`;
	}
	return `${svg}</g>`;
}

/** The bottom line: the mains indicator, when known, and the caption, centered together. */
function statusLine(caption: string, grid: boolean | undefined, center: number, y: number, size: number): string {
	if (grid === undefined) {
		return text(center, y, size, GREY, caption);
	}

	const scale = size / 18;
	const iconWidth = 16 * scale;
	const gap = caption ? 6 : 0;
	// SVG text cannot be measured here, so its width is estimated.
	const textWidth = caption.length * size * 0.5;
	const x = center - (iconWidth + gap + textWidth) / 2;
	return gridIcon(grid, x, y - 15 * scale, scale) + text(x + iconWidth + gap + textWidth / 2, y, size, GREY, caption);
}

/** A lightning bolt and the power, right aligned at x. */
function powerLabel(watts: number, x: number, y: number, size: number): string {
	const value = `${Math.round(Math.abs(watts))} W`;
	// Estimated as in statusLine; digits are about 0.56 em wide, " W" about 1.2 em.
	const textWidth = ((value.length - 2) * 0.56 + 1.2) * size;
	const scale = size / 17;
	const left = x - textWidth - 10 * scale - 2;
	const bolt = `<path id="bolt" transform="translate(${left} ${y - 14 * scale}) scale(${scale})" d="M6 0L0 9h4l-1 7 7-10H6l1-6z" fill="${YELLOW}"/>`;
	return bolt + text(x, y, size, GREY, value, 400, "end");
}

export function renderSvg(title: string, snapshot: Snapshot, size: Size): string {
	const { width, height } = size;
	const dial = height < width;
	const center = width / 2;
	const { value, color, caption, level } = content(snapshot);
	const header = fitTitle(title, width);
	// "100%" is wider than the other values and would reach the edges of a physical key.
	const valueSize = value.length > 5 ? 30 : dial ? 36 : value.length > 3 ? 38 : 44;

	let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
	svg += `<rect width="${width}" height="${height}" fill="#000000"/>`;
	svg += text(center, dial ? 20 : 24, header.size, GREY, header.text, 600);
	svg += text(center, dial ? 58 : 72, valueSize, color, value, 700);

	if (level !== undefined) {
		const barWidth = dial ? 150 : 108;
		const x = (width - barWidth - 6) / 2;
		const y = dial ? 66 : 80;
		const barHeight = dial ? 14 : 22;
		const fill = Math.round(((barWidth - 8) * level) / 100);
		svg += `<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="4" fill="none" stroke="${WHITE}" stroke-width="2"/>`;
		svg += `<rect x="${x + barWidth + 2}" y="${y + barHeight / 4}" width="5" height="${barHeight / 2}" rx="1" fill="${WHITE}"/>`;
		svg += `<rect x="${x + 4}" y="${y + 4}" width="${fill}" height="${barHeight - 8}" rx="1" fill="${color}"/>`;
	}

	const captionY = level === undefined ? (dial ? 84 : 104) : dial ? 95 : 119;
	const grid = snapshot.status === "online" ? snapshot.grid : undefined;
	// On a dial the status shares its line with the power and makes room for it.
	svg += statusLine(caption, grid, dial && level !== undefined ? center - 8 : center, captionY, dial ? 14 : 16);

	if (snapshot.status === "online") {
		const { battery, power } = snapshot;
		// Inset from the corners, which are rounded off on the physical keys.
		const [inset, y, fontSize] = dial ? [6, 95, 13] : [16, 136, 14];
		if (battery.temperature !== undefined) {
			svg += text(inset, y, fontSize, GREY, `${Math.round(battery.temperature)}°C`, 400, "start");
		}
		if (power) {
			svg += powerLabel(power.watts, width - inset, y, fontSize);
		}
	}
	return `${svg}</svg>`;
}

export const toDataUri = (svg: string): string => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
