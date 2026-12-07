# Input

There is no pointer and no keyboard. The wearer moves focus one step at a time and selects. Every extra control is another gesture.

## Common to display glasses

| Rule | Basis |
|---|---|
| Design for a small gesture set: move, select, go back. | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation/), [Even](https://hub.evenrealities.com/docs/build/display) |
| Nothing may depend on hover or drag. | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation/) |
| Avoid text entry. Offer choices, voice, or a step on the phone. | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation/) |
| Show clearly which item has focus. | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation/) |

## Meta Ray-Ban Display web apps

Gestures arrive as arrow keys and Enter. The WebView moves focus between elements by itself, and the Back gesture calls `history.back()`.

| Rule | Number | Basis | Lint |
|---|---|---|---|
| Use plain focusable HTML and let the built-in navigation move focus. Do not write your own arrow-key focus manager. | | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation/) | |
| Do not use a positive `tabindex`. | | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation/) | `input/positive-tabindex` |
| Do not add your own Back, Home or Close buttons. | | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/design/guides/screen-patterns/) | `input/in-app-back` |
| Keep the history short. | 5 entries at most, the first screen included | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation/) | |
| Give every focusable control an accessible name. | | vendor: [Meta](https://raw.githubusercontent.com/meta/meta-wearables-webapp/main/AGENTS.md) | `input/unnamed-control` |
| No password or date inputs. | | vendor: [Meta](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation/) | `input/text-entry` |
| Ask for sensor or location permission only inside a user action. | | vendor: [Meta](https://raw.githubusercontent.com/meta/meta-wearables-webapp/main/AGENTS.md) | |

## Even G2

An Even Hub app has a Plugin experience: a web page in the Even app that sends the glasses pages of containers and receives gestures. It may also have a Widget, a Dashboard view that the Even app fills from the app's backend and that takes no input of its own ([Widgets](https://hub.evenrealities.com/docs/build/widgets)). The rules below are for the Plugin experience.

Gestures are press, double press, swipe up, swipe down and long press. There is no camera and no speaker. Do not count on the Plugin experience running in the background: what the phone does to it there depends on the OS, the Even app version and how it was loaded. Sources: [Even Hub documentation](https://hub.evenrealities.com/docs/build/display), [Background & Lifecycle](https://hub.evenrealities.com/docs/build/background-lifecycle).

| Rule | Number | Basis | Lint |
|---|---|---|---|
| Set `isEventCapture: 1` on exactly one text or list container per page. With none, list and text input have no target; contextual menu selections still arrive. The flag on an image container does not count. | 1 | vendor: [Even](https://hub.evenrealities.com/docs/build/device-apis) | `input/event-capture` |
| Tap then long press opens the system menu. An app can add items to it; keep every action reachable by tap as well. | 10 items at most, names of 32 UTF-8 bytes, each `itemID` a unique non-zero 32-bit integer | vendor: [Even](https://hub.evenrealities.com/docs/build/contextual-menu) | `menu/length`, `menu/item-id` |
| Read a long press and its release from `sysEvent`, `textEvent` and `listEvent`, counting each press once. End an open press when you rebuild the page and on foreground exit, not only on release. Official sources disagree on where the pair arrives and whether a rebuild loses the release. | | record: [`long-press-routing-disagrees`](../data/records/even-g2/long-press-routing-disagrees.json) | |
