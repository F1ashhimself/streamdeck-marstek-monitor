# Monitor for Marstek

**Elgato Stream Deck monitor for Marstek**: a plugin that shows the charge of a **Marstek Venus E 3.0** battery using its local API. No cloud, no account, read-only.

Unofficial project, not affiliated with Marstek.

## Features

- State of charge with a colored battery: green above 50 %, yellow 21–50 %, red 20 % and below
- Charging / discharging / idle status
- Temperature in the bottom left corner, power in watts with a lightning bolt in the bottom right
- Keys and Stream Deck + dials
- Mains power indicator next to the status
- Data is refreshed about every 16 seconds, sooner after a failed poll
- Shows **Offline** only when the battery answers nothing for 3 polls in a row, and recovers automatically

## Requirements

- Windows 10 or later
- Stream Deck app 7.1 or later
- The battery and the PC on the same local network

## Prepare the battery

1. Enable **Open API** (local API) on the battery in the Marstek app. If your app version has no such switch, use a tool such as [Marstek Venus Monitor](https://rweijnen.github.io/marstek-venus-monitor/latest/).
2. Note the UDP port (default `30000`).
3. Find the battery IP address in your router. Reserve it in the router's DHCP settings so it does not change.

## Install without the Marketplace

### From a package

Download `*.streamDeckPlugin` (for example from the artifacts of a GitHub Actions run, after unzipping) and double-click it. Stream Deck installs the plugin.

To create the package yourself, see the next section and run `npm run pack`. The file appears in `dist`.

### From source

Requires [Node.js](https://nodejs.org) 24 or later.

```powershell
npm ci
npm run build
npx streamdeck link com.f1ashhimself.marstek-monitor.sdPlugin
npx streamdeck restart com.f1ashhimself.marstek-monitor
```

`link` makes Stream Deck use the plugin straight from this folder, so do not move or delete it. To remove it, run `npx streamdeck unlink com.f1ashhimself.marstek-monitor`.

## Set up

1. In the Stream Deck app, open the **Monitor for Marstek** category.
2. Drag **Battery** to a key, or to a dial on Stream Deck +.
3. To rename it, type into the **Title** field at the top. The name is set per key or dial; when empty, it is `Marstek battery`. Leave **Show Title** (the **T** menu) off, or Stream Deck draws the text a second time.
4. Fill in the connection settings. They are shared by all keys and dials.

| Setting | Default | Description |
| --- | --- | --- |
| IP address | none | IPv4 address of the battery |
| UDP port | `30000` | Open API port |

## Power

Power is the sum of the battery's grid and off-grid outputs. A positive output is shown as **Discharging**, a negative one as **Charging**.

## Mains power indicator

| Icon | Meaning |
| --- | --- |
| Green plug | The battery has mains power |
| Red crossed-out plug | No mains power |
| No icon | Unknown: Modbus TCP does not answer |

The local Open API does not report mains power, so the plugin reads the grid voltage over **Modbus TCP** (port `502`, read-only). Tested on a Venus E 3.0. Without Modbus everything else still works.

## Troubleshooting

| Shown | What to check |
| --- | --- |
| `Set IP` | The IP address is empty or incomplete, or the port is invalid |
| `...` | Waiting for the first answer |
| `Offline` | Battery powered on, Open API enabled, correct IP and port, same network. Failed requests and their reasons are written to `com.f1ashhimself.marstek-monitor.sdPlugin\logs` |

- If Windows Firewall asks, allow Stream Deck's Node.js on private networks.
- Other software that polls the battery (for example Home Assistant) can cause missed answers, especially on the same PC.
- The Marstek local API depends on the firmware. Keep it up to date.
- Logs are in `com.f1ashhimself.marstek-monitor.sdPlugin\logs`.

## Development

| Command | Description |
| --- | --- |
| `npm test` | Unit tests. No battery needed: they use a fake UDP station |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Build the plugin |
| `npm run watch` | Rebuild and restart the plugin on changes |
| `npm run validate` | Validate the plugin with the Elgato CLI |
| `npm run pack` | Create the `.streamDeckPlugin` package |
| `npm run assets` | Regenerate the plugin icon and Marketplace images |

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs tests, type check, build, validation and packaging on every push and pull request.

`ui/sdpi-components.js` is [sdpi-components](https://sdpi-components.dev) 4.0.1, bundled so the settings page works offline; see the license notice inside the file.
