import streamDeck from "@elgato/streamdeck";

import { BatteryAction } from "./actions/battery.ts";
import { Controller } from "./controller.ts";
import { request } from "./marstek-client.ts";
import { readGridVoltage } from "./modbus.ts";
import type { GlobalSettings } from "./settings.ts";

const controller = new Controller(request, readGridVoltage, (message) => streamDeck.logger.warn(message));

streamDeck.settings.onDidReceiveGlobalSettings<GlobalSettings>((ev) => controller.configure(ev.settings));
streamDeck.actions.registerAction(new BatteryAction(controller));

await streamDeck.connect();
controller.configure(await streamDeck.settings.getGlobalSettings<GlobalSettings>());
