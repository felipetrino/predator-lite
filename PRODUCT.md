# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

A Windows desktop app built with Electron. The interface is HTML, CSS and JavaScript in one small window plus a tray menu.

## Users

Owners of the Acer Predator Helios 300 (PH315-52), including people who are not technical. They want to change how the fans behave, check temperatures or set the keyboard lights, then get back to what they were doing. The app has to explain itself.

## Product Purpose

Replace the everyday features of Acer PredatorSense with something lighter: fan control, temperature monitoring and keyboard lighting. It works when a person can choose a fan mode in one click and close the window.

## Positioning

It talks directly to the laptop firmware through WMI, without PredatorSense and without a background service of its own. It is open source under GPL-3.0-or-later.

## Operating Context

- Mostly sits in the tray. Closing the window hides it; Exit quits and tries to restore Auto.
- Opens from the tray, with Windows, or with the laptop's PredatorSense button when that option is on.
- Needs administrator rights.
- The fan curve, manual speeds and heat protection only work while the app is running.

## Capabilities and Constraints

- **Fans:** Auto, Silent, Game, Max, a custom curve and manual speeds from 30% to 100%.
- **Heat protection:** the curve and manual speeds switch to Max at 90 °C, and return to Auto when the CPU temperature cannot be read. This must never be removed or weakened.
- **Monitoring:** CPU, GPU and system temperatures, fan RPM and a 5-minute graph.
- **Keyboard:** six effects, four colour zones in Static, brightness, speed, direction and the 30-second idle timeout.
- **Tested hardware:** only the PH315-52 with BIOS V1.12. Other models may use different codes.
- **Not available:** battery charge limit, because the tested laptop does not report it.
- **Language:** the interface is currently English only.
- **Terms:** "In use" means the laptop is following that setting now. "Apply changes" means the screen shows something that was not sent yet.

## Brand Commitments

- Name: PredatorLite.
- Icon: the shield in `assets/icon.png`.

## Evidence on Hand

- Tests on a real PH315-52, listed under "Testing status" in `README.md`.
- No testimonials, user counts, benchmarks or comparisons with PredatorSense exist. Do not invent them.
- The heat protection was only tested with simulated temperatures. Do not claim more.

## Product Principles

1. **Simple and quick first.** When a choice is needed, prefer fewer options on screen and one click for the common task.
2. **Heat protection always wins** over the chosen mode.
3. **Explain in plain words.** Assume the person does not know what WMI or a fan curve is.
