import { connect } from "node:net";

export const MODBUS_PORT = 502;

/** AC voltage of the grid connection, in 0.1 V. */
const GRID_VOLTAGE_REGISTER = 32200;

/** Size of a response carrying one register, and of an error response. */
const RESPONSE_LENGTH = 11;
const EXCEPTION_LENGTH = 9;

export type GridReadOptions = { signal?: AbortSignal; timeoutMs?: number; port?: number };

export type ReadGridVoltage = (host: string, options?: GridReadOptions) => Promise<number>;

/** The Venus E 3.0 answers with the frame written out as hex text ("00 01 …") instead of binary. */
function toFrame(data: Buffer): Buffer {
	if (data[0] === 0) {
		return data;
	}
	const pairs = data.toString("latin1").match(/\b[0-9a-f]{2}\b/gi) ?? [];
	return Buffer.from(pairs.join(""), "hex");
}

/** Reads the grid voltage in volts over Modbus TCP. */
export const readGridVoltage: ReadGridVoltage = (host, { signal, timeoutMs = 3000, port = MODBUS_PORT } = {}) =>
	new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(new Error("Aborted"));
			return;
		}

		const socket = connect({ host, port });
		let received = Buffer.alloc(0);

		const finish = (error: Error | undefined, volts = 0): void => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			socket.destroy();
			if (error) {
				reject(error);
			} else {
				resolve(volts);
			}
		};

		const onAbort = (): void => finish(new Error("Aborted"));
		const timer = setTimeout(() => finish(new Error("Modbus timed out")), timeoutMs);
		signal?.addEventListener("abort", onAbort);

		socket.on("error", (error) => finish(error));
		socket.on("close", () => finish(new Error("Modbus connection closed")));
		socket.on("connect", () => {
			// Transaction 1, unit 1, function 3 (read holding registers), one register.
			const query = Buffer.from([0, 1, 0, 0, 0, 6, 1, 3, 0, 0, 0, 1]);
			query.writeUInt16BE(GRID_VOLTAGE_REGISTER, 8);
			socket.write(query);
		});
		socket.on("data", (data) => {
			received = Buffer.concat([received, data]);
			const frame = toFrame(received);
			if (frame.length >= EXCEPTION_LENGTH && frame[7] !== 3) {
				finish(new Error("Modbus error response"));
			} else if (frame.length >= RESPONSE_LENGTH) {
				finish(undefined, frame.readUInt16BE(9) / 10);
			}
		});
	});
