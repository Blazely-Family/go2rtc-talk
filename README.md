# go2rtc Talk Card

Two Home Assistant dashboard cards for talking to a camera's speaker through [go2rtc](https://github.com/AlexxIT/go2rtc):

- **Talk** (`custom:go2rtc-talk-card`): live talk from the device's microphone. Tap to start, then tap to stop (two-way: you keep hearing the camera on the same page). It can also be set to hold-to-talk (walkie-talkie).
- **Phrase** (`custom:go2rtc-phrase-card`): a quick-reply tile. A tap speaks a text-to-speech phrase through the same speaker, then optionally runs an action (for example, opening a gate after "Come in").

Both cards look like Home Assistant tile cards and only *send* sound. Pictures and the camera's own sound stay with whatever camera card you already use, so adding a Talk button never replaces or reloads your camera view.

## How it works

```
 panel browser ──WebRTC, send-only audio──▶ go2rtc ──backchannel──▶ camera speaker
       │                                      ▲
       │  phrase: TTS clip from Home Assistant │
       └──────────── same line ───────────────┘
```

- The card connects to go2rtc's WebSocket API (`/api/ws?src=<stream>`) with one send-only audio track.
- The microphone is only switched on while you are talking, and it is switched off the moment you stop.
- A phrase is fetched from Home Assistant's text-to-speech (as a media source, so any signed-in user can use it). It is played into the same kind of line, so a phrase and a live talk never fight over the speaker.

### Knowing who has the speaker

Only one person can use a door's speaker at a time. Every Talk and Phrase tile for that door, on every screen, shows who has it and greys out until it is free again ("Kitchen is talking", "Office is sending a phrase").

- **With the go2rtc Talk integration** (recommended): Home Assistant decides who gets the speaker. A second claim is refused, so two screens can't both start talking. Every screen sees the holder's name. The integration also notices when a screen disappears mid-talk and frees the speaker by itself. Its entities can drive automations, such as sending other screens back to their home view when someone starts talking.
- **Without it**: the card asks go2rtc every few seconds whether someone is already sending sound. Busy still works, but nobody's name is known.

## Requirements

- go2rtc with a stream whose source supports two-way audio (a backchannel). Use a stream that has *only* the talk source if you can: the card never needs video from go2rtc.
- go2rtc's `api` must allow the dashboard's origin (`origin: "*"` or your Home Assistant address), and its WebRTC port must be reachable from the screens that use the card.
- Home Assistant must be served over HTTPS (or opened on localhost), because browsers only allow the microphone on secure pages.

## Install

1. In Home Assistant, add this repository as a custom **Dashboard** repository, then download it.
2. The resource `/hacsfiles/go2rtc-talk-card/go2rtc-talk-card.js` is added for you. If it isn't, add it as a JavaScript module.

## Configure

Both cards have a visual editor. In YAML:

```yaml
# With the go2rtc Talk integration
type: custom:go2rtc-talk-card
entity: binary_sensor.front_door_talking
```

```yaml
# Straight to go2rtc, no integration
type: custom:go2rtc-talk-card
url: https://go2rtc.example.lan:1984
stream: front_door_talk
press: hold
```

```yaml
type: custom:go2rtc-phrase-card
entity: binary_sensor.front_door_talking
name: On my way
message: Hello! Please wait there, someone is on the way.
tts_engine: tts.example_voice
after_action:
  action: perform-action
  perform_action: script.example_after_greeting
```

| option | card | default | what it does |
|---|---|---|---|
| `entity` | both | | the door's **Talking** entity from the go2rtc Talk integration |
| `url`, `stream` | both | | instead of `entity`: go2rtc's address as the *browser* reaches it, and the stream to talk to |
| `name`, `icon`, `color` | both | Talk / `mdi:microphone` | how the tile looks; `color` takes Home Assistant colour names or any CSS colour |
| `from` | both | the signed-in user's name | the name other screens see while this one has the speaker |
| `press` | Talk | `tap` | `tap`: tap to start, tap to stop (two-way). `hold`: talk while held |
| `max_seconds` | Talk | `300` | a talk ends by itself after this long; `0` = never |
| `message`, `tts_engine` | Phrase | | the words, and the text-to-speech entity that says them |
| `language`, `tts_options` | Phrase | | passed to the TTS engine |
| `label` | Phrase | `Send` | the tile's second line when idle |
| `after_action` | Phrase | | any Home Assistant action, run once the phrase has played |
| `ice_servers` | both | none | WebRTC ICE servers, only needed when the screen and go2rtc are on networks that can't reach each other directly |

### Theme variables

| variable | default | used for |
|---|---|---|
| `--state-active-color` | amber | the tile colour while talking or speaking |
| `--go2rtc-talk-active-icon-color` | `--primary-background-color` | the icon on the filled, active tile |

### Echo

In two-way mode, the camera's sound plays from the same device whose microphone is open. The card asks the browser for echo cancelling, which usually handles the screen's side. Whether the *camera* cancels its own speaker in its own microphone depends on the camera. If people hear themselves back, switch that card to `press: hold`.

## How the code is laid out

Every file does one job and starts with a comment saying what it takes in and what it gives back. The two card files only wire nodes together.

```
src/go2rtc-talk-card.js      entry: registers both cards
src/door-tile-card.js        what both cards share: find the door, follow who has the speaker,
                             draw the tile, wire presses, stop when the card leaves the screen
src/talk-card.js             Talk card: voice session + the clock on the tile
src/phrase-card.js           Phrase card: phrase session + follow-up action

press ──▶ session ──▶ take-turn ──▶ claim-turn  (who gets the speaker)
              │              └────▶ talk-line ──▶ go2rtc-signal   (the WebRTC line)
              ├── voice:  open-mic
              └── phrase: fetch-tts-clip ──▶ clip-to-track
hass ──▶ read-door-state ─┐
go2rtc ──▶ watch-go2rtc-busy ─┴──▶ pick-*-view ──▶ render-tile
```

| folder | files | job |
|---|---|---|
| `nodes/config/` | read-door-config, read-talk-config, read-phrase-config, editor-schemas | card settings and defaults; the visual editor forms (Home Assistant draws them) |
| `nodes/door/` | go2rtc-urls, resolve-door, read-door-state, claim-turn, poll-go2rtc-busy, watch-go2rtc-busy | which door, who has its speaker, claiming and giving it back |
| `nodes/line/` | go2rtc-signal, talk-line | the send-only WebRTC connection to go2rtc |
| `nodes/audio/` | open-mic, fetch-tts-clip, clip-to-track | sound sources: the microphone, or a TTS clip turned into a track |
| `nodes/session/` | take-turn, session-state, voice-session, phrase-session | the steps of a talk or a phrase, with clean-up on every path |
| `nodes/view/` | pick-talk-view, pick-phrase-view, describe-busy, describe-error, pick-color | what the tile says and what colour it is |
| `nodes/render/` | render-tile, styles | drawing the tile |
| `nodes/input/` | press-control | tap or hold, on touch, mouse and keyboard |
| `nodes/ha/` | load-ha-elements, fire-action | Home Assistant's tile icon, and running a normal HA action |

## Develop

```
npm install
npm test        # config, views, door state, sessions and the line, against fakes
npm run build   # bundles src/ into dist/go2rtc-talk-card.js
```

## Licence

MIT
