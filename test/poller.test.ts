import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import type { Request } from "../src/marstek-client.ts";
import type { ReadGridVoltage } from "../src/modbus.ts";
import { parsePower, Poller, type Snapshot } from "../src/poller.ts";

const endpoint = { host: "192.168.1.50", port: 30000 };

function setup(t: TestContext) {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });

	const station = {
		online: true,
		silent: undefined as string | undefined,
		drop: 0,
		soc: 80,
		calls: 0,
		volts: 233 as number | undefined,
	};
	const request: Request = async (_, method) => {
		station.calls++;
		if (!station.online || station.silent === method || station.drop-- > 0) {
			throw new Error("timed out");
		}
		return method === "Bat.GetStatus" ? { soc: station.soc } : { ongrid_power: -500, offgrid_power: 100 };
	};
	const readGridVoltage: ReadGridVoltage = async () => {
		if (!station.online || station.volts === undefined) {
			throw new Error("timed out");
		}
		return station.volts;
	};

	const snapshots: Snapshot[] = [];
	const poller = new Poller(request, readGridVoltage, (snapshot) => snapshots.push(snapshot), 30_000, 0);

	const advance = async (ms: number): Promise<void> => {
		t.mock.timers.tick(ms);
		await new Promise((resolve) => setImmediate(resolve));
	};

	return { station, poller, snapshots, advance };
}

test("waits for the interval between successful polls", async (t) => {
	const { station, poller, advance } = setup(t);
	poller.configure(endpoint);
	poller.start();

	await advance(0);
	assert.deepEqual(poller.snapshot, {
		status: "online",
		battery: { soc: 80, temperature: undefined, capacity: undefined },
		power: { watts: -400, ongrid: -500, average: -400 },
		grid: true,
	});

	station.soc = 81;
	await advance(29_999);
	assert.equal(station.calls, 2);
	await advance(1);
	assert.equal(station.calls, 4);
	poller.stop();
});

test("goes offline after three failures and recovers when the station is back", async (t) => {
	const { station, poller, advance } = setup(t);
	poller.configure(endpoint);
	poller.start();
	await advance(0);

	station.online = false;
	await advance(30_000);
	await advance(30_000);
	assert.equal(poller.snapshot.status, "online", "keeps the last value after two failures");
	await advance(30_000);
	assert.equal(poller.snapshot.status, "offline");
	await advance(30_000);
	assert.equal(poller.snapshot.status, "offline");

	station.online = true;
	await advance(30_000);
	assert.equal(poller.snapshot.status, "online");
	poller.stop();
});

test("stays online while the station answers at least one request", async (t) => {
	const { station, poller, advance } = setup(t);
	const power = () => (poller.snapshot.status === "online" ? poller.snapshot.power : "not online");
	poller.configure(endpoint);
	poller.start();
	await advance(0);

	station.silent = "ES.GetMode";
	for (let i = 0; i < 3; i++) {
		await advance(30_000);
	}
	assert.equal(poller.snapshot.status, "online");
	assert.equal(power(), undefined);

	station.silent = "Bat.GetStatus";
	for (let i = 0; i < 3; i++) {
		await advance(30_000);
	}
	assert.equal(poller.snapshot.status, "online");
	poller.stop();
});

test("repeats a dropped request within the same poll", async (t) => {
	const { station, poller, advance } = setup(t);
	station.drop = 2;
	poller.configure(endpoint);
	poller.start();
	await advance(0);

	assert.equal(station.calls, 4);
	assert.equal(poller.snapshot.status, "online");
	poller.stop();
});

test("polls again after 5 seconds while requests fail", async (t) => {
	const { station, poller, advance } = setup(t);
	station.silent = "ES.GetMode";
	poller.configure(endpoint);
	poller.start();
	await advance(0);
	assert.equal(station.calls, 4);

	station.silent = undefined;
	await advance(5000);
	assert.equal(station.calls, 6);
	await advance(29_999);
	assert.equal(station.calls, 6);
	poller.stop();
});

test("does not poll more often when keys reappear, and stops while none are visible", async (t) => {
	const { station, poller, advance } = setup(t);
	poller.configure(endpoint);
	poller.start();
	await advance(0);

	poller.stop();
	await advance(10_000);
	poller.start();
	await advance(0);
	assert.equal(station.calls, 2);
	assert.equal(poller.snapshot.status, "online");

	poller.stop();
	await advance(60_000);
	assert.equal(station.calls, 2);
});

test("discards data and polls the new address after it changes", async (t) => {
	const { station, poller, advance } = setup(t);
	poller.start();
	assert.equal(poller.snapshot.status, "unconfigured");

	poller.configure(endpoint);
	assert.equal(poller.snapshot.status, "loading");
	await advance(1000);
	assert.equal(poller.snapshot.status, "online");

	poller.configure({ ...endpoint, port: 30001 });
	assert.equal(poller.snapshot.status, "loading");
	poller.configure(undefined);
	await advance(60_000);
	assert.equal(station.calls, 2);
});

test("reports lost mains power and hides the indicator when Modbus stops answering", async (t) => {
	const { station, poller, advance } = setup(t);
	const grid = () => (poller.snapshot.status === "online" ? poller.snapshot.grid : "not online");
	poller.configure(endpoint);
	poller.start();
	await advance(0);

	station.volts = 10;
	await advance(30_000);
	assert.equal(grid(), false);

	station.volts = undefined;
	await advance(30_000);
	await advance(30_000);
	assert.equal(grid(), false);
	await advance(30_000);
	assert.equal(grid(), undefined);
	poller.stop();
});

test("treats a response without power data as a failure", () => {
	assert.throws(() => parsePower({ offgrid_power: 0 }));
});
