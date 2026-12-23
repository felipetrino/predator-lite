# PredatorLite

Lightweight open-source alternative to Acer PredatorSense for the **Acer Predator Helios 300 (PH315-52)**, built with Electron and direct WMI calls (`AcerGamingFunction`).

![Vibe-coded](https://img.shields.io/badge/vibe--coded-with%20AI-14DCFF?style=flat-square)

> Vibe-coded with AI assistance — scope, real-hardware testing (`PH315-52`), and validation by me.

---

## Overview

PredatorLite replaces the core day-to-day features of Acer PredatorSense without heavy background services. It communicates directly with the firmware through PowerShell CIM calls to the `root\WMI` classes `AcerGamingFunction`, and `APGeAction`, exposing fan control, hardware monitoring, and keyboard lighting through a small desktop and tray interface.

## Features

- **Fan modes:** Auto, Silent, Game, your own fan curve, Max and manual speed (`30%`–`100%`). All except manual are also in the tray.
- **Shortcuts:** `Alt+1` to `Alt+3` choose Auto, Silent or Game, `Alt+4` opens the custom curve, `Alt+5` chooses Max, `Ctrl+1` to `Ctrl+3` open the tabs and `Esc` cancels a change that is not in use yet.
- **Fan safety:** The fan curve reaches `100%` at 85 °C. The curve and manual speeds switch to Max at 90 °C and return to Auto if the CPU temperature cannot be read. The window shows a notice while this is active.
- **Monitoring:** CPU, GPU and system temperatures, fan RPM and a 5-minute temperature graph. While the window is hidden, readings only run if the fan curve or manual speeds are active.
- **Keyboard lighting:** Static (4 zones), Breathing, Neon, Wave, Shifting and Zoom, with brightness, speed and direction.
- **Keyboard timeout:** Turn the 30-second idle backlight timeout on or off.
- **Remembers your settings:** Fan and lighting choices are reapplied when the app opens and after sleep.
- **Start with Windows:** Starts in the tray through a scheduled task (installed version only).
- **PredatorSense button:** Optionally opens the app with the laptop's PredatorSense button (needs a Windows restart).
- **System tray:** Closing the window hides it. Quitting tries to restore Auto fan mode.
- **Single instance, error reporting and UAC elevation:** The installed app requests administrator rights.

## Tested Hardware & Compatibility

- **Model:** Acer Predator Helios 300 (`PH315-52`)
- **BIOS:** `V1.12`
- **OS:** Windows (with `root\WMI` `AcerGamingFunction` available)

Other Acer Predator models or BIOS revisions may use different sensor IDs or expect a different parameter type for `SetGamingRgbKb` (e.g., byte array instead of `UInt32`). Verify your WMI class signatures before adapting.

## Requirements

- Windows 10/11 with PowerShell (`powershell.exe`)
- **Administrator privileges** (required for the WMI calls)
- [Node.js](https://nodejs.org/) `22.12.0` or newer and `npm` *(only if running or building from source — tested with Node.js `v26.15.1`, Electron `^45.8.2`, and `electron-builder` `^26.18.0`)*

## Installation & Usage

### Pre-built Executables (Recommended)

1. Download `PredatorLite-2.3.0-setup.exe` from the [Releases](https://github.com/felipetrino/predator-lite/releases) page.
2. Run the installer and accept the Windows Administrator (UAC) prompt.
   - *SmartScreen notice:* Because the binaries are not digitally signed, Windows SmartScreen will usually display an unrecognized app warning on first launch (`More info` → `Run anyway`).

### Running from Source

1. Clone the repository and install dependencies:
   ```powershell
   git clone https://github.com/felipetrino/predator-lite.git
   cd predator-lite
   npm ci
   ```

2. Open **PowerShell as Administrator**, navigate to the project folder, and start the app:
   ```powershell
   npm start
   ```

### Building Windows Executables

Open **PowerShell as Administrator** inside the project folder and run:

```powershell
npm run build
```

The installer (`PredatorLite-2.3.0-setup.exe`) will be placed in `dist/`.

## WMI Reference (`PH315-52`, BIOS `V1.12`)

All calls target `root\WMI` via `Get-CimInstance` / `Invoke-CimMethod`. Unless another class is named, the method belongs to `AcerGamingFunction`.

| Method | Purpose | Input Format (`gmInput`) | Notes |
| --- | --- | --- | --- |
| `SetGamingFanBehavior` | Set fan mode | `(gpuMode << 22) \| (cpuMode << 16) \| 0x9` | Bits `0` and `3` select CPU and GPU. Modes: `1` Auto (`0x410009`), `2` Max (`0x820009`), `3` Manual (`0xC30009`) |
| `SetGamingFanSpeed` | Manual fan speed | `(percent << 8) \| target` | `target`: `1` (CPU), `4` (GPU). Requires manual mode (`0xC30009`) first |
| `GetGamingSysInfo` | Read temps / RPM | `UInt32` sensor ID | Output in `(gmOutput >> 8)` when `(gmOutput & 0xFF) == 0` |
| `SetGamingRgbKb` | 4-zone static RGB | `UInt32`: `(B << 24) \| (G << 16) \| (R << 8) \| zone` | `zone`: `1`, `2`, `4`, `8` (left to right) |
| `SetGamingKBBacklight` | Lighting effects | 16 bytes: mode, speed, brightness, `8` for Wave, direction, R, G, B, `0`, `1` | Static uses only mode `0` and brightness |
| `APGeAction.SetFunction` | 30 s keyboard timeout | `UInt64`: off `0x88402`, on `0x1E6400088402` (brightness `100`) | Read with `GetFunction(0x88401)`; bits 40-47 hold the timeout |

**Mapped `GetGamingSysInfo` Sensor IDs:**

- `0x101` — CPU Temperature (°C, mask `0xFF`)
- `0xA01` — GPU Temperature (°C, mask `0xFF`)
- `0x301` — System Temperature (°C, mask `0xFF`)
- `0x201` — CPU Fan Speed (RPM, mask `0xFFFF`)
- `0x601` — GPU Fan Speed (RPM, mask `0xFFFF`; typically reads `0` when the fan is idle/stopped)

## Project Structure

```text
predator-lite/
├── assets/
│   └── icon.png       # PNG icon used for the system tray and window
├── build/
│   ├── icon.svg       # Vector icon used by electron-builder for Windows executables
│   └── installer.nsh  # Refreshes shortcuts on update; removes app data, startup task and button remap on uninstall
├── test/
│   └── main.test.js   # Tests for the fan, button, install location and settings rules (npm test)
├── main.js            # Electron main process, tray, settings, fan curve, IPC and WMI calls
├── preload.js         # Context-isolated bridge exposing predatorAPI
├── index.html         # UI layout and Content Security Policy
├── styles.css         # UI styles
├── renderer.js        # UI state, temperature graph and controls
├── package.json       # Scripts, metadata, electron-builder config, and dev dependencies
├── package-lock.json  # Locked dependency tree
├── LICENSE            # GNU General Public License v3.0
├── README.md          # Documentation
└── .gitignore
```

## Changelog

- **`v2.3.0`** — Added an option to open the app with the PredatorSense button, a custom curve mode with editing before activation, notices for heat protection and failed commands, keyboard shortcuts and support for Windows contrast themes; the app returns to the previous mode when the laptop refuses one.
- **`v2.2.0`** — Added fan profiles, fan curve, temperature graph, keyboard effects, keyboard timeout switch, saved settings and start with Windows; fixed the GPU fan mode, which used the wrong bits in earlier versions; the interface is now English only. Security: removed the portable build, limited start with Windows to the installed version, moved app data to an administrator-only folder, isolated PowerShell from user environment variables and disabled unused Electron runtime options.
- **`v2.1.0`** — Raised the manual fan minimum to `30%`; restores Auto on exit; syncs the window with tray mode changes; reports PowerShell errors and timeouts; serializes hardware commands and avoids overlapping sensor reads; shows `N/A` for unavailable readings; allows a single instance; added a Content Security Policy.
- **`v2.0.1`** — Added custom hexagonal shield icon (`build/icon.svg` and `assets/icon.png`), fixed tray and taskbar/window icons (`getAppIcon()` and `AppUserModelId`), configured `electron-builder` for Windows portable and NSIS installer `.exe` builds (`requireAdministrator`), and added vibe-coding/AI-assistance disclosure.
- **`v2.0.0`** — Added live temperature/RPM monitoring (every 3s, paused when hidden) and 4-zone static RGB keyboard control; switched PowerShell execution to `-EncodedCommand`.
- **`v1.0.0`** — Initial release with WMI fan control (Auto, Max/Turbo, manual sliders), system tray integration, and bilingual UI (`PT-BR` / `EN-US`).

## Notes & Disclaimer

- **Testing status:** CPU and GPU fan control, the fan curve, profiles, sensors, keyboard lighting, the keyboard timeout, sleep and start with Windows were tested on a `PH315-52` with PredatorSense disabled. Turning the PredatorSense button option on and off was also tested, but not its cleanup on uninstall. Not every keyboard effect was tried, and the 90 °C protection was only tested with simulated temperatures.
- **Battery charge limit:** Not included. `BatteryControl` reports no available functions on the tested `PH315-52` (BIOS `V1.12`).
- **Fan curve and 90 °C protection:** They only work while the app is running.
- **GPU RPM at idle:** `0 RPM` is expected when the GPU fan is stopped in Auto mode.
- **Auto restore limits:** Auto may not be restored if the process is killed, crashes, or Windows shuts down or logs off.
- **Start with Windows:** Works only when the app is in `C:\Program Files`. If an earlier version was installed in another folder, uninstall it first and then install again. Uninstalling also removes the startup task.
- **PredatorSense button:** Windows remaps the button (scan code `E0 75`) to `F24` for the whole computer, using the `Scancode Map` registry value. Other remapped keys are kept. The app must be running, and turning the option off or uninstalling restores the button after a restart.
- **App data:** The installed version keeps its settings in `C:\Program Files\PredatorLite Data`. Updating keeps this folder and uninstalling removes it. Settings from versions before `v2.2.0` are not imported.
- **Unsigned binaries:** Windows SmartScreen may warn before launching.
- **Use at your own risk:** This software sends WMI commands directly to hardware. Always watch temperatures when using manual speeds or a custom curve.

## AI / Vibe-Coding Disclosure

This project was **vibe-coded** with AI assistance. I define the goals, guide the iterations and test on real hardware (`PH315-52`, BIOS `V1.12`); see **Testing status** above for what is still untested. Review the code carefully before adapting it to other models.

## License

Distributed under the [GNU General Public License v3.0](LICENSE) (`GPL-3.0-or-later`). Modified versions and compiled builds that are distributed must remain under the same license with source code available.

