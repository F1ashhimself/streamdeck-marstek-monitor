import assert from "node:assert/strict";
import { test } from "node:test";

import type { Snapshot } from "../src/poller.ts";
import { chargeColor, KEY_SIZE, powerStatus, renderSvg } from "../src/render.ts";
import { parseSettings, parseTitle } from "../src/settings.ts";

const online: Snapshot = {
	status: "online",
	battery: { soc: 64, temperature: 27 },
	power: { watts: -800 },
};

test("settings fall back to the default port", () => {
	assert.deepEqual(parseSettings({ host: " 192.168.1.50 " }), {
		endpoint: { host: "192.168.1.50", port: 30000 },
	});
});

test("an empty title falls back to the default and line breaks are flattened", () => {
	assert.equal(parseTitle("  "), "Marstek battery");
	assert.equal(parseTitle("Garage\nbattery"), "Garage battery");
});

test("settings reject an incomplete address or an invalid port", () => {
	assert.equal(parseSettings({ host: "192.168.1" }).endpoint, undefined);
	assert.equal(parseSettings({ host: "192.168.1.50", port: "70000" }).endpoint, undefined);
});

test("colors and status follow the thresholds", () => {
	assert.deepEqual([51, 50, 21, 20].map(chargeColor), ["#3ddc84", "#ffc233", "#ffc233", "#ff4d4f"]);
	assert.deepEqual([-800, 800, 4].map(powerStatus), ["Charging", "Discharging", "Idle"]);
});

test("renders the title, charge, status, temperature and power", () => {
	const render = () => renderSvg("Marstek battery", online, KEY_SIZE);

	assert.match(render(), />Marstek battery<.*>64%<.*>Charging<.*>27°C<.*id="bolt".*>800 W</);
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
