// Generates the PNG plugin icon and the Marketplace images from the same renderer the plugin uses.
import { Resvg } from "@resvg/resvg-js";
import { readFileSync, writeFileSync } from "node:fs";

import type { Snapshot } from "../src/poller.ts";
import { DIAL_SIZE, KEY_SIZE, renderSvg, type Size, type View } from "../src/render.ts";

const png = (svg: string, width: number): Buffer =>
	new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: true } }).render().asPng();

const pluginDir = "com.f1ashhimself.marstek-monitor.sdPlugin/imgs";
const icon = readFileSync(`${pluginDir}/actions/key.svg`, "utf8");
writeFileSync(`${pluginDir}/plugin/marketplace.png`, png(icon, 256));
writeFileSync(`${pluginDir}/plugin/marketplace@2x.png`, png(icon, 512));
// The store icon carries a caption. The shapes are inlined because resvg drops text in nested SVGs.
const shapes = icon.replace(/^<svg[^>]*>|<\/svg>\s*$/g, "").replace(/<rect width="144" height="144"[^>]*\/>/, "");
const appIcon =
	`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="#000000"/>` +
	`<g transform="translate(-2 -22)">${shapes}</g>` +
	`<text x="72" y="112" font-family="Segoe UI, Arial" font-size="23" font-weight="700" fill="#ffffff" text-anchor="middle">for Marstek</text></svg>`;
writeFileSync("store/app-icon.png", png(appIcon, 288));

const online = (soc: number, watts: number, grid = true): Snapshot => ({
	status: "online",
	battery: { soc, temperature: 27 },
	power: { watts },
	grid,
});

type Tile = [Snapshot, Size?, View?];

function board(heading: string, caption: string, tiles: Tile[]): string {
	const gap = 48;
	const scale = 2;
	const widths = tiles.map(([, size = KEY_SIZE]) => size.width * scale);
	let x = (1920 - widths.reduce((sum, width) => sum + width + gap, -gap)) / 2;

	let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="960"><rect width="1920" height="960" fill="#15171c"/>`;
	const label = (y: number, size: number, color: string, value: string) =>
		`<text x="960" y="${y}" font-family="Segoe UI, Arial" font-size="${size}" fill="${color}" text-anchor="middle">${value}</text>`;
	svg += label(200, 80, "#ffffff", heading) + label(820, 40, "#a0a4ab", caption);
	tiles.forEach(([snapshot, size = KEY_SIZE, view], index) => {
		const height = size.height * scale;
		// resvg drops text inside nested images and <svg> elements, so only the content is embedded.
		const content = renderSvg("Marstek battery", snapshot, size, view).replace(/^<svg[^>]*>|<\/svg>$/g, "");
		svg += `<g transform="translate(${x} ${500 - height / 2}) scale(${scale})">${content}</g>`;
		x += widths[index] + gap;
	});
	return `${svg}</svg>`;
}

const boards = {
	thumbnail: board("Monitor for Marstek", "Unofficial plugin · local network · no cloud", [
		[online(92, -1200)],
		[online(46, 650)],
		[online(14, 300, false)],
	]),
	"gallery-1-keys": board("Everything at a glance", "Charge, power and temperature", [
		[online(64, -800)],
		[online(38, 450)],
	]),
	"gallery-2-dial": board("Stream Deck + dials", "Mains power indicator shows an outage", [
		[online(78, -600), DIAL_SIZE],
		[online(52, 420, false), DIAL_SIZE],
	]),
	"gallery-3-status": board("Always know the status", "Recovers automatically when the battery is back", [
		[{ status: "unconfigured" }],
		[{ status: "offline" }],
		[online(100, 0)],
	]),
	"gallery-4-runtime": board("Time left", "Press a key to see the time to empty or full", [
		[online(64, 212), KEY_SIZE, { screen: "runtime" }],
		[online(62, -1200), KEY_SIZE, { screen: "runtime" }],
	]),
};

for (const [name, svg] of Object.entries(boards)) {
	writeFileSync(`store/${name}.png`, png(svg, 1920));
}
