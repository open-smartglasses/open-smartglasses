# Even Realities G2

Read with `hud-design`. Facts and sources: [`data/devices/even-g2.json`](../../data/devices/even-g2.json).

## How an app runs

An Even Hub app has up to two parts in one package:

- The **Plugin experience**: a web page inside the Even phone app. It does not draw pixels. It sends the glasses a page made of containers through `@evenrealities/even_hub_sdk`, and receives gesture events back. Every app has one, if only as a settings page.
- A **Widget**, optional: a view on the glasses Dashboard, declared in `widget/layout.json` and `widget/manifest.json`. The Even app fetches data from the app's backend and fills the view. See [Widgets](#widgets).

The glasses have no camera and no speaker. Display, Text and lists, and Input below are for the Plugin experience. Its container limits do not apply to Widgets.

## Display

- 576×288, green only, 16 brightness levels in images and borders. Text has 5 (`textColor` 0–4, SDK 0.0.14 and later): 4 when a page is created or rebuilt without it, unchanged by a `textContainerUpgrade` without it. Keep levels two apart; adjacent ones barely differ.
- Three container types: text, list, image. Each is placed by pixel position and size.
- A page holds 4 image containers and 8 text or list containers at most.
- An image container is 288×144 at most.
- The font is fixed. Control length, not size.

## Text and lists

- A text container takes 1,000 characters when a page is created or rebuilt, and 2,000 in an update. About 400 to 500 fill the screen.
- Limits are counted in UTF-8 bytes: 999 per text container and 63 per list item in the simulator. Korean, Japanese and Chinese characters take 3 bytes each.
- A list holds 20 items of 64 characters. Keep it to 7 where you can: each item is one swipe.
- A list cannot be changed in place. Rebuild the page.
- A container name is 16 characters at most.

## Input

- Gestures: press, double press, swipe up, swipe down, long press.
- Exactly one text or list container per page receives list and text input. Set `isEventCapture: 1` on it and on no other. With none, list and text input have no target; contextual menu selections still arrive. Image containers take no input; the flag on one does not count.
- Tap then long press opens the system menu. Do not build on the gesture itself. Since SDK 0.0.14 and Even App 2.2.9 an app can add up to 10 items to that menu, labels of at most 32 UTF-8 bytes, written as verbs, each with a unique non-zero `itemID`. A selection arrives as `menuItemClickEvent` whichever container captures events. Keep every action reachable by tap as well.
- The SDK checks the menu and `textColor` before they reach the host. A bad menu or an out-of-range `textColor` fails the whole call: `createStartUpPageContainer` returns `invalid` (1), `rebuildPageContainer` and `textContainerUpgrade` return `false`, and an `[EvenHub:CODE]` error is logged. Check those results.
- A long press, when the system does not take it, arrives as `LONG_PRESS_EVENT` (9) and `LONG_PRESS_RELEASE_EVENT` (10). Official sources disagree on which envelope carries them; see the record below.

## Widgets

Source: [Widgets](https://hub.evenrealities.com/docs/build/widgets). They need Even Realities App 2.5.0 and `min_sdk_version` 0.0.16 or later.

- Two views, both required: Card, 352×288, and Expanded, 576×288. They share configuration and data.
- Per view: at most 8 text containers, and 4 image containers of at most 100×100 (20 to 100 on each side for CLI 0.3.1). Text and image containers only.
- Text is a fixed size 20 with a 28 px line height. It wraps and is clipped at the container edge. 32 UTF-8 bytes per container in the layout and in default data; 512 in refreshed data.
- No input: a Widget shows information and has no tap actions. Settings and account connection live in the Plugin experience.
- The Even app refreshes the data every `data.interval` seconds, at least 60, while it runs and the Widget is on the Dashboard. Return display-ready strings from the backend.
- The lint does not check Widgets.

## Known issues

Open [compatibility records](../../data/records) for Even G2. Each says how far it was reproduced.

<!-- generated:notes-even-g2 -->
- **The background-state skill imports two functions the SDK does not export.** Do not apply the skill. Save state with bridge.setLocalStorage and restore it on launch. ([record](../../data/records/even-g2/background-state-skill-missing-api.json), runtime)
- **The CLI has no non-interactive login; CI must reuse a copied session.** Store credentials.yaml as a CI secret under a job-owned XDG_CONFIG_HOME, delete the local copy after the job, and never run evenhub logout in CI. ([record](../../data/records/even-g2/cli-login-interactive-only.json), reported)
- **Official templates break the store's name rule, and the CLI packed one.** Unless the app is officially affiliated with written approval, rename it before submitting, and set min_sdk_version to the SDK the app is built with. osg-lint --device even-g2 --manifest app.json checks the name and that min_sdk_version is present. ([record](../../data/records/even-g2/examples-declare-sdk-below-store-floor.json), runtime)
- **After the exit dialog appears, image updates fail until the app is relaunched.** Reach the dialog only from an explicit Exit item in an in-app menu, the Chess pattern the guidelines accept, and fall back to text after repeated sendFailed. Mode 0 behind a custom confirmation avoids it, but review rejects that on the root page. ([record](../../data/records/even-g2/exit-dialog-breaks-image-updates.json), reported)
- **After the exit dialog appears, the microphone will not open until the app is relaunched.** Reach the dialog only from an explicit Exit item in an in-app menu. When audioControl(true) keeps returning false, ask the user to relaunch the app. ([record](../../data/records/even-g2/exit-dialog-stops-microphone.json), reported)
- **Hot reload leaves a blank display: createStartUpPageContainer returns 1.** Relaunch the simulator or the app after each edit, or call rebuildPageContainer when createStartUpPageContainer returns 1 and check that result too. ([record](../../data/records/even-g2/hot-reload-blank-display.json), simulator)
- **An image sent right after a text update fails with sendFailed.** Wait about 500 ms after the last textContainerUpgrade before calling updateImageRawData. This avoided it in the one report, on SDK 0.0.11. ([record](../../data/records/even-g2/image-after-text-update-fails.json), reported)
- **On iOS a WebView killed in the background comes back as a white screen.** Save state with setLocalStorage as it changes and restore it on launch, so a relaunch resumes where the user left off. ([record](../../data/records/even-g2/ios-background-webview-white-screen.json), reported)
- **Official skills and docs disagree on where a long press arrives and whether CI can send one.** Read eventType 9 and 10 from sysEvent, textEvent and listEvent. Ignore a second start while a press is open and a release with none open, so one press counts once whichever envelopes carry it. Do not leave state that only the release can clear: end an open press when you rebuild the page and on FOREGROUND_EXIT_EVENT. Drive the pair in CI with long_press and long_press_release on simulator 0.9.1 or later. ([record](../../data/records/even-g2/long-press-routing-disagrees.json), simulator)
- **Characters outside the firmware font are dropped with no placeholder.** Draw unsupported scripts on the phone and send them as images, within the limit of 4 image containers of 288 x 144 per page. Image containers do not scroll. ([record](../../data/records/even-g2/missing-glyphs-dropped.json), reported)
- **One press can deliver two events: a textEvent, then a sysEvent.** Debounce presses across textEvent and sysEvent together, not per envelope. The first reporter ignores any press within 1.2 s of the previous one. ([record](../../data/records/even-g2/press-delivers-two-events.json), reported, disputed)
- **The quickstart read taps from textEvent until 2026-11-28, but taps arrive in sysEvent.** Read presses from sysEvent with eventType ?? 0, as the handle-input skill does. If a text-container click can also arrive, act on only one of the two. ([record](../../data/records/even-g2/quickstart-reads-taps-from-text-event.json), simulator, disputed)
- **Clearing a native timer can cancel an SDK timer.** Keep a reference to the native setTimeout from a module evaluated before the SDK, or avoid clearing timers created before the SDK was imported. ([record](../../data/records/even-g2/sdk-timer-id-collision.json), runtime)
- **The simulator draws more image containers than the glasses show.** Keep to 4 image containers per page whatever the simulator shows. ([record](../../data/records/even-g2/simulator-allows-extra-image-containers.json), reported)
- **A single tap arrives with no eventType, so === CLICK_EVENT never matches.** Coalesce only when the envelope exists: event.sysEvent ? (event.sysEvent.eventType ?? 0) : null. Coalescing the optional chain (event.sysEvent?.eventType ?? 0) turns every other event into a tap. ([record](../../data/records/even-g2/tap-has-no-event-type.json), simulator)
- **Text limits are UTF-8 bytes, one below the documented character counts.** Count UTF-8 bytes (new TextEncoder().encode(text).length): at most 999 per text container, 1,999 per text update and 63 per list item. ([record](../../data/records/even-g2/text-limits-in-bytes.json), reported)
<!-- /generated -->

## Check

```bash
node packages/lint/bin/osg-lint.js <url of the app> --device even-g2 --manifest app.json
```

The lint loads the app with a stand-in for the Even host and checks the glasses page its Plugin experience builds while loading, with that page's contextual menu and text brightness, and any call the SDK refused. Then it taps the event container: once as the glasses send a tap, and in the forms apps often expect. An app that answers only the latter is reported. The taps reach the app, so run it on a local build or with a test backend, or pass `--no-taps`. Pages reached after a tap are not checked.

`--manifest` checks `app.json` for a missing `min_sdk_version`, which `evenhub pack` also rejects, and for what `pack` lets through and the review rejects: "Even" in the name, a network permission with no whitelist. Set `min_sdk_version` to the SDK the app is built with. Even's docs state no lowest value that applies to every app; Widgets need 0.0.16 or later.
