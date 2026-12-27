import {
	action,
	SingletonAction,
	type TitleParametersDidChangeEvent,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import type { Controller } from "../controller.ts";

@action({ UUID: "com.f1ashhimself.marstek-monitor.battery" })
export class BatteryAction extends SingletonAction {
	#controller: Controller;

	constructor(controller: Controller) {
		super();
		this.#controller = controller;
	}

	override onWillAppear(ev: WillAppearEvent): void {
		const target = ev.action;
		if (target.isDial()) {
			this.#controller.add({ id: target.id, kind: "dial", show: (image) => target.setFeedback({ canvas: image }) });
		} else if (target.isKey()) {
			this.#controller.add({ id: target.id, kind: "key", show: (image) => target.setImage(image) });
		}
	}

	/** Sent when the action appears and whenever the user edits the Title field. */
	override onTitleParametersDidChange(ev: TitleParametersDidChangeEvent): void {
		this.#controller.rename(ev.action.id, ev.payload.title);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		this.#controller.remove(ev.action.id);
	}
}
