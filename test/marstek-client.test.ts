import assert from "node:assert/strict";
import { createSocket, type Socket } from "node:dgram";
import { once } from "node:events";
import { test, type TestContext } from "node:test";

import { request } from "../src/marstek-client.ts";

type Reply = (message: { id: number; method: string }) => string[];

async function fakeStation(t: TestContext, reply: Reply): Promise<{ host: string; port: number }> {
	const server: Socket = createSocket("udp4");
	server.on("message", (data, remote) => {
		for (const response of reply(JSON.parse(data.toString()))) {
			server.send(response, remote.port, remote.address);
		}
	});
	server.bind(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => server.close());
	return { host: "127.0.0.1", port: server.address().port };
}

test("returns the result matching the request id and ignores other datagrams", async (t) => {
	const endpoint = await fakeStation(t, ({ id }) => [
		"garbage",
		JSON.stringify({ id: id + 1000, result: { soc: 1 } }),
		JSON.stringify({ id, result: { soc: 80 } }),
	]);

	assert.deepEqual(await request(endpoint, "Bat.GetStatus", { localPort: 0 }), { soc: 80 });
});

test("rejects an error response", async (t) => {
	const endpoint = await fakeStation(t, ({ id }) => [JSON.stringify({ id, error: { code: -32601 } })]);

	await assert.rejects(request(endpoint, "ES.GetMode", { localPort: 0 }), /failed/);
});

test("rejects when the station does not answer or the request is aborted", async (t) => {
	const endpoint = await fakeStation(t, () => []);

	await assert.rejects(request(endpoint, "Bat.GetStatus", { localPort: 0, timeoutMs: 50 }), /timed out/);

	const abort = new AbortController();
	const pending = request(endpoint, "Bat.GetStatus", { localPort: 0, signal: abort.signal });
	abort.abort();
	await assert.rejects(pending, /Aborted/);
});
