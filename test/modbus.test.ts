import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";

import { readGridVoltage } from "../src/modbus.ts";

async function fakeModbus(t: TestContext, response: Buffer | string): Promise<number> {
	const server = createServer((socket) => socket.once("data", () => socket.end(response)));
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => server.close());
	return (server.address() as AddressInfo).port;
}

test("reads the voltage from the text response of the station and from a binary one", async (t) => {
	const text = await fakeModbus(t, "00 01 00 00 00 05 01 03 02 09 1B");
	const binary = await fakeModbus(t, Buffer.from([0, 1, 0, 0, 0, 5, 1, 3, 2, 0, 100]));

	assert.equal(await readGridVoltage("127.0.0.1", { port: text }), 233.1);
	assert.equal(await readGridVoltage("127.0.0.1", { port: binary }), 10);
});

test("rejects a Modbus error response", async (t) => {
	const port = await fakeModbus(t, "00 01 00 00 00 03 01 83 02");

	await assert.rejects(readGridVoltage("127.0.0.1", { port }), /error response/);
});
