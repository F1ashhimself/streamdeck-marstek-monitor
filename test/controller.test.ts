import assert from "node:assert/strict";
import { test } from "node:test";

import { Controller, FRAME_MS, RUNTIME_SCREEN_MS } from "../src/controller.ts";

test("animates the main screen and returns to it from the runtime screen", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
	const controller = new Controller(
		async (_, method) => (method === "Bat.GetStatus" ? { soc: 50 } : { ongrid_power: 500 }),
		async () => 230,
	);
	const images: string[] = [];
	const advance = async (ms: number): Promise<void> => {
		t.mock.timers.tick(ms);
		await new Promise((resolve) => setImmediate(resolve));
	};
	const screen = () => Buffer.from(images.at(-1)!.split(",")[1], "base64").toString();

	controller.configure({ host: "192.168.1.50" });
	controller.add({ id: "key", kind: "key", show: (image) => void images.push(image) });
	await advance(1000);
	await advance(3000);

	let count = images.length;
	await advance(FRAME_MS);
	assert.equal(images.length, count + 1);

	controller.toggle("key");
	assert.match(screen(), />RUNTIME</);
	count = images.length;
	await advance(FRAME_MS);
	assert.equal(images.length, count, "the runtime screen is not animated");

	await advance(RUNTIME_SCREEN_MS);
	assert.match(screen(), /liquid-surface/);

	controller.remove("key");
	count = images.length;
	await advance(FRAME_MS);
	assert.equal(images.length, count);
});
