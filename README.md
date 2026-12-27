# Monitor for Marstek

I wanted to see the charge of my Marstek Venus E 3.0 without opening the phone app, so I made this Stream Deck plugin. It talks to the battery directly over your local network, needs no account and only reads data.

It works on regular keys and on Stream Deck + dials. The key fills up with liquid to match the charge and turns red at 20 %. You also get the temperature, the power going in or out, and whether there is mains power. Press the key or dial (or tap the screen) to see how long the battery will last, or how long until it is full.

This is an unofficial project, not affiliated with Marstek.

## Requirements

- Windows 10 or later
- Stream Deck app 7.1 or later
- The battery and the PC on the same local network

## Prepare the battery

1. Turn on **Open API** in the Marstek app. Some app versions don't have the switch; [Marstek Venus Monitor](https://rweijnen.github.io/marstek-venus-monitor/latest/) can enable it instead.
2. Note the UDP port (usually `30000`).
3. Look up the battery's IP address in your router, and reserve it there so it doesn't change.

## Install without the Marketplace

If you have a `.streamDeckPlugin` file (GitHub Actions builds one on every push), just double-click it.

To run it from source you need [Node.js](https://nodejs.org) 24 or later:

```powershell
npm ci
npm run build
npx streamdeck link com.f1ashhimself.marstek-monitor.sdPlugin
npx streamdeck restart com.f1ashhimself.marstek-monitor
```

`link` makes Stream Deck use the plugin straight from this folder, so keep the folder where it is. `npx streamdeck unlink com.f1ashhimself.marstek-monitor` removes it.

## Set up

Drag **Battery** from the **Monitor for Marstek** category to a key or dial, then fill in the settings. They are shared by all keys and dials.

| Setting | Default | What it is |
| --- | --- | --- |
| IP address | none | The battery's IPv4 address |
| UDP port | `30000` | Open API port |
| Reserve, % | `12` | The level where your battery stops discharging |

To rename a key or dial, use the **Title** field. Keep **Show Title** (in the **T** menu) off, otherwise the name is drawn twice.

## What you see

**Power.** A green arrow up means charging, and the number is what the battery draws from the grid. A yellow arrow down means discharging.

**Plug.** White means there is mains power, red and crossed out means there isn't. The Open API doesn't report this, so the plugin reads the grid voltage over Modbus TCP (port `502`). If Modbus doesn't answer, there is no plug and everything else still works.

**Time left.** The battery doesn't report it, so it's an estimate from the capacity, the charge and the recent power draw. It ignores conversion losses, so treat it as a rough figure. The screen goes back after 10 seconds, or on another press.

Data is refreshed about every 16 seconds.

## Troubleshooting

- **Set IP:** the address or port in the settings is missing or wrong.
- **Offline:** the battery hasn't answered several times in a row. Check that it is on, Open API is enabled and both devices are on the same network. It reconnects by itself.
- If Windows Firewall asks, allow Stream Deck's Node.js on private networks.
- Other tools polling the battery (Home Assistant, for example) can make it miss requests.
- The local API depends on the firmware, so keep it up to date.

Errors are logged to `com.f1ashhimself.marstek-monitor.sdPlugin\logs`.

## Development

| Command | Description |
| --- | --- |
| `npm test` | Unit tests, no battery needed |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Build the plugin |
| `npm run watch` | Rebuild and restart the plugin on changes |
| `npm run validate` | Validate the plugin with the Elgato CLI |
| `npm run pack` | Create the `.streamDeckPlugin` package |
| `npm run assets` | Regenerate the plugin icon and Marketplace images |

The settings page uses [sdpi-components](https://sdpi-components.dev) 4.0.1, bundled so it works offline. Its license is inside `ui/sdpi-components.js`.
