import assert from "node:assert/strict";
import { test } from "node:test";

import type { Snapshot } from "../src/poller.ts";
import { KEY_SIZE, renderSvg } from "../src/render.ts";
import { estimateRuntime } from "../src/runtime.ts";
import { parseSettings, parseTitle } from "../src/settings.ts";

const online: Snapshot = {
	status: "online",
	battery: { soc: 64, temperature: 27 },
	power: { watts: -800 },
};

test("settings fall back to the default port", () => {
	assert.deepEqual(parseSettings({ host: " 192.168.1.50 " }), {
		endpoint: { host: "192.168.1.50", port: 30000 },
		reserve: 12,
	});
	assert.equal(parseSettings({ reserve: "0" }).reserve, 0);
	assert.equal(parseSettings({ reserve: "abc" }).reserve, 12);
});

test("an empty title falls back to the default and line breaks are flattened", () => {
	assert.equal(parseTitle("  "), "Marstek battery");
	assert.equal(parseTitle("Garage\nbattery"), "Garage battery");
});

test("settings reject an incomplete address or an invalid port", () => {
	assert.equal(parseSettings({ host: "192.168.1" }).endpoint, undefined);
	assert.equal(parseSettings({ host: "192.168.1.50", port: "70000" }).endpoint, undefined);
});

test("renders the title, charge, temperature and power over the liquid", () => {
	const svg = renderSvg("Marstek battery", online, KEY_SIZE);

	assert.match(svg, /id="liquid-surface".*>Marstek battery<.*>64<.*>%<.*>27°C<.*id="arrow-up".*>800 W</);
});

test("shows the grid draw while charging and the output while discharging", () => {
	const render = (watts: number, ongrid: number) =>
		renderSvg("t", { ...online, power: { watts, ongrid } }, KEY_SIZE);

	assert.match(render(-700, -900), />900 W</);
	assert.match(render(300, 250), /id="arrow-down".*>300 W</);
});

test("the liquid turns red at low charge and moves with the phase", () => {
	const low: Snapshot = { ...online, battery: { soc: 20 } };

	assert.match(renderSvg("t", online, KEY_SIZE), /url\(#liquid\)/);
	assert.match(renderSvg("t", low, KEY_SIZE), /url\(#liquid-low\)/);
	assert.notEqual(renderSvg("t", online, KEY_SIZE), renderSvg("t", online, KEY_SIZE, { phase: 1 }));
});

test("estimates the time to the reserve and to full", () => {
	const battery = { soc: 62, capacity: 5000 };

	assert.deepEqual(estimateRuntime(battery, { watts: 500 }, 12), { time: "5h 0m", caption: "left at 500W" });
	assert.deepEqual(estimateRuntime(battery, { watts: -900, average: -1000 }, 12), {
		time: "1h 54m",
		caption: "until full",
	});
	assert.equal(estimateRuntime({ soc: 10 }, { watts: 500 }, 12).time, "0m");
	assert.equal(estimateRuntime({ soc: 100 }, { watts: -100 }, 12).time, "Full");
	assert.equal(estimateRuntime(battery, { watts: 2 }, 12).caption, "idle");
	assert.equal(estimateRuntime(battery, undefined, 12).time, "--");
});

test("renders the runtime screen without the liquid", () => {
	const svg = renderSvg("t", online, KEY_SIZE, { screen: "runtime" });

	assert.match(svg, />RUNTIME<.*>2h 18m<.*>until full<.*id="runtime-bar"/);
	assert.doesNotMatch(svg, /liquid/);
});

test("shows Offline instead of data while keeping the title", () => {
	const svg = renderSvg("Garage", { status: "offline" }, KEY_SIZE);

	assert.match(svg, />Garage<.*>Offline</);
	assert.doesNotMatch(svg, /%/);
});

test("shows the mains indicator only when its state is known", () => {
	assert.match(renderSvg("t", { ...online, grid: true }, KEY_SIZE), /grid-on/);
	assert.match(renderSvg("t", { ...online, grid: false }, KEY_SIZE), /grid-off/);
	assert.doesNotMatch(renderSvg("t", online, KEY_SIZE), /grid-/);
});

test("escapes and truncates a long custom title", () => {
	const svg = renderSvg("<A & B> battery in the far away garage", online, KEY_SIZE);

	assert.match(svg, /&#60;A &#38; B&#62;/);
	assert.match(svg, /…</);
	assert.doesNotMatch(svg, /garage/);
});
