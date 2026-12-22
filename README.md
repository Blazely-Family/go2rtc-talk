# go2rtc Talk

Talk to your cameras' speakers from Home Assistant dashboards, through [go2rtc](https://github.com/AlexxIT/go2rtc), and let every screen know who is talking.

One install gives you:

- **Talk card** (`custom:go2rtc-talk-card`): a live call with the camera. Tap to start and tap to stop. Your microphone goes to the camera's speaker, and the camera's sound comes back on the same line and plays on *this screen only*, for as long as the call lasts. It can also be set to hold-to-talk (walkie-talkie).
- **Phrase card** (`custom:go2rtc-phrase-card`): a quick-reply tile. A tap speaks a text-to-speech phrase on the same speaker, then optionally runs an action (for example, opening a gate after "Come in").
- **Reply card** (`custom:go2rtc-reply-card`): a "write a reply" tile. A tap opens a pop-up on this screen only; whatever you type there is spoken by the camera's speaker. Enter sends (there is a Send button too, for keyboards without one), and Cancel, the close button, Escape or a tap outside closes it without sending.
- **The go2rtc Talk integration**: each camera speaker becomes a device that knows who is using it. Only one screen can use a speaker at a time, and every other screen shows who it is ("Kitchen is talking", "Office is sending a phrase") and greys out until it is free.

The integration serves the cards to your dashboards itself, so there is no dashboard resource to add, and the cards always match the integration's version.

All the cards look like Home Assistant tile cards. Pictures stay with whatever camera card you already use, so adding a Talk button never replaces or reloads your camera view. Because a call brings its own sound, that camera card can stay muted: a screen that merely shows the camera is silent, and only the screen in a call plays what the camera hears.

## How it works

```
 panel browser ──WebRTC audio: mic ───────▶ go2rtc ──backchannel──▶ camera speaker
               ◀─────────── camera's sound ──        ◀──────────────── camera microphone
       │                                      ▲
       │  phrase: TTS clip from Home Assistant │  (send only)
       └──────────── same kind of line ───────┘
```

- The card connects to go2rtc's WebSocket API (`/api/ws?src=<stream>`). A call has a receive-only audio line for the camera's sound and a send-only line for the microphone, the same shape go2rtc's own player uses. A phrase has the send-only line alone.
- The microphone is only switched on while you are talking, and it is switched off the moment you stop.
- Phrases and replies (spoken text) take one of two routes:
  - **Through Home Assistant**, when the speaker has a **media player** set (the camera's own speaker as Home Assistant sees it, for example from the camera's integration). The card calls the `go2rtc_talk.say` action and Home Assistant speaks the text on that media player. The screen needs no path to go2rtc at all, so this works on any screen or phone that can reach Home Assistant. Only live talk needs the direct line.
  - **Over the screen's own line**, when no media player is set. The text-to-speech clip is fetched from Home Assistant (as a media source, so any signed-in user can use it) and played into a send-only line to go2rtc.
- Either way the speaker is held while the text plays, so a phrase and a live talk never fight over the speaker.

## Requirements

- go2rtc with a stream whose source supports two-way audio (a backchannel). For a call, the stream also needs the camera's audio. The card never asks for video, so go2rtc only pulls the audio while someone is talking.
- go2rtc's `api` must allow the dashboard's origin (`origin: "*"` or your Home Assistant address), and its WebRTC port must be reachable from the screens that use the card.
- Home Assistant must be served over HTTPS (or opened on localhost), because browsers only allow the microphone on secure pages.

## Install

1. Add this repository to Home Assistant's Marketplace as a custom **Integration** repository and download it.
2. Restart Home Assistant, then reload your dashboards once so they pick up the cards.
3. **Settings → Devices & services → Add integration → go2rtc Talk.** Enter:
   - **Address Home Assistant uses**: how Home Assistant reaches go2rtc, for example `http://192.0.2.10:1984`.
   - **Address dashboards use**: how the browsers showing your dashboards reach go2rtc. This is often an HTTPS address through a reverse proxy, because browsers only allow the microphone on secure pages.
4. On the new entry, **Add speaker** for each camera speaker: a name, the go2rtc stream, and optionally the camera and the camera's speaker as a media player (so spoken text goes through Home Assistant, see [How it works](#how-it-works)).
5. Add Talk, Phrase and Reply cards, picking the speaker in their editors.

## Speakers in Home Assistant

Each **speaker** (a go2rtc stream whose source can play sound on a camera's speaker) becomes a device with these entities:

| entity | example | state |
|---|---|---|
| Talking | `binary_sensor.front_door_speaker_talking` | on while someone has the speaker |
| Talking from | `sensor.front_door_speaker_talking_from` | the name of the screen or person who has it |
| Talk type | `sensor.front_door_speaker_talk_type` | `voice` (live talk) or `phrase` (a spoken phrase) |
| Duck camera sound | `switch.front_door_speaker_duck_camera_sound` | setting: turn the camera's sound down while you speak (see [Echo](#echo)) |
| Duck hold | `number.front_door_speaker_duck_hold` | setting: how long the camera stays down after you stop speaking, in ms (default 600) |
| Duck level | `number.front_door_speaker_duck_level` | setting: the camera's volume while ducked, in % (default 10; 0 mutes it) |
| Duck trigger | `number.front_door_speaker_duck_trigger` | setting: how loud your microphone must be to count as speaking, in dB (default -40) |

If you pick the speaker's camera when adding it, the speaker's device is shown under the camera's device.

These are ordinary entities, so automations can use them. For example: when someone starts talking, send the other wall panels back to their home view, or pause announcements to that speaker.

### Actions

The cards call these; you normally don't need to.

- `go2rtc_talk.claim` (target: a speaker's Talking entity; `client_id`, `from`, `kind`): takes the speaker. It is refused with a "Speaker busy" error while another client holds it.
- `go2rtc_talk.release` (same target; `client_id`): gives it back. Only the client that claimed it can release it.
- `go2rtc_talk.say` (same target; `message`, `tts_engine`, optional `language`, `options`, `from`, `client_id`): speaks the message on the speaker's media player and returns once it has been spoken. The speaker is held (as a `phrase`) while it plays, and the action is refused with "Speaker busy" while someone else holds it. Automations and scripts can use it too, so their messages show up on every screen and never talk over a live call.

Any signed-in user can call them, so wall panels with their own non-admin logins work.

### A screen that disappears mid-talk

While a speaker is held, Home Assistant asks go2rtc every two seconds whether a talker is still connected to that stream. If the holder has gone (page closed, power lost, network dropped) for longer than the time it takes to connect, the speaker is freed. No turn lasts longer than 30 minutes. If go2rtc itself can't be reached, nothing is freed early. A message Home Assistant is speaking itself (`say`) never shows in go2rtc, so it is left alone and freed when it finishes.

## Configure

Both cards have a visual editor. In YAML:

```yaml
# A speaker set up in go2rtc Talk
type: custom:go2rtc-talk-card
entity: binary_sensor.front_door_speaker_talking
```

```yaml
# Straight to go2rtc, no speaker set up
type: custom:go2rtc-talk-card
url: https://go2rtc.example.lan:1984
stream: front_door_talk
press: hold
```

```yaml
type: custom:go2rtc-phrase-card
entity: binary_sensor.front_door_speaker_talking
name: On my way
message: Hello! Please wait there, someone is on the way.
tts_engine: tts.example_voice
after_action:
  action: perform-action
  perform_action: script.example_after_greeting
```

```yaml
type: custom:go2rtc-reply-card
entity: binary_sensor.front_door_speaker_talking
tts_engine: tts.example_voice
```

| option | card | default | what it does |
|---|---|---|---|
| `entity` | all | | the speaker's **Talking** entity from the go2rtc Talk integration |
| `url`, `stream` | all | | instead of `entity`: go2rtc's address as the *browser* reaches it, and the stream to talk to |
| `name`, `icon`, `color` | all | Talk / `mdi:microphone`; Reply / `mdi:message-text-outline` | how the tile looks; `color` takes Home Assistant colour names or any CSS colour |
| `from` | all | the signed-in user's name | the name other screens see while this one has the speaker |
| `press` | Talk | `tap` | `tap`: tap to start, tap to stop (two-way). `hold`: talk while held |
| `listen` | Talk | `true` | bring the camera's sound back and play it here while talking; set `false` if another card on the page already plays it |
| `noise_suppression` | Talk | `true` | ask the browser to clean background noise out of the mic; turn off if voices come out robotic (some tablets suppress too hard). Echo cancelling stays on either way |
| `max_seconds` | Talk | `300` | a talk ends by itself after this long; `0` = never |
| `message`, `tts_engine` | Phrase | | the words, and the text-to-speech entity that says them |
| `tts_engine` | Reply | | the text-to-speech entity that says what was typed |
| `language`, `tts_options` | Phrase, Reply | | passed to the TTS engine |
| `label` | Phrase, Reply | `Send`; Reply: `Type a message` | the tile's second line when idle |
| `after_action` | Phrase | | any Home Assistant action, run once the phrase has played |
| `title`, `placeholder`, `send_label` | Reply | the tile's name / a hint / `Send` | the pop-up's heading, the hint in the empty box, and the send button |
| `max_length` | Reply | `200` | the longest message the box takes, in characters |
| `ice_servers` | all | none | WebRTC ICE servers, only needed when the screen and go2rtc are on networks that can't reach each other directly |

### Theme variables

| variable | default | used for |
|---|---|---|
| `--state-active-color` | amber | the tile colour while talking or speaking |
| `--go2rtc-talk-active-icon-color` | `--primary-background-color` | the icon on the filled, active tile |

### Echo

In two-way mode, the camera's sound plays from the same device whose microphone is open. The card asks the browser for echo cancelling, which usually handles the screen's side. Whether the *camera* cancels its own speaker in its own microphone depends on the camera. If people hear themselves back, turn on that speaker's **Duck camera sound**: while you speak, the Talk card turns the camera's sound down on your screen, and brings it back once you have been quiet for the **Duck hold** time. The camera's echo of your voice arrives a little late, so raise Duck hold until the tail of the echo is gone; raise **Duck trigger** if room noise keeps the camera turned down. The settings are read live, so you can tune them mid-talk. Safari on iPhone and iPad doesn't let a page change a player's volume, so there ducking mutes the camera instead. Or switch the card to `press: hold` for walkie-talkie style.

Cards set up with `url` and `stream` instead of `entity` still work without any speaker set up: they ask go2rtc every few seconds whether someone is already sending sound, so busy still shows, but nobody's name is known.

## How the code is laid out

Every file does one job and starts with a comment saying what it takes in and what it gives back.

### The integration (`custom_components/go2rtc_talk/`)

`__init__.py` only wires the parts together.

| file | job |
|---|---|
| `__init__.py` | wiring: one go2rtc server per entry, one speaker per subentry, actions and websocket registered once |
| `config_flow.py` | set-up screens: the server (with reconfigure), and adding or changing a speaker (stream, camera, media player) |
| `speaker.py` | one speaker at run time: its settings, who holds it, and its watchdog |
| `speaker_turn.py` | who holds a speaker: claim, release, refuse when busy. Pure state, no Home Assistant calls |
| `watchdog.py` | while a speaker is held, frees it once go2rtc shows the holder has gone |
| `say.py` | speaks text on a speaker's media player through Home Assistant, holding the speaker until it has been spoken |
| `go2rtc_talkers.py` | asks go2rtc how many talkers (audio-only connections) a stream has |
| `entity.py` | the bases for speaker entities: the device (under its camera), and updating on every change of turn |
| `binary_sensor.py` | Talking, which is also where the claim, release and say actions land |
| `sensor.py` | Talking from, and Talk type |
| `switch.py`, `number.py` | the ducking settings: Duck camera sound; Duck hold, level and trigger (kept through restarts) |
| `services.py` | the claim, release and say actions |
| `websocket.py` | `go2rtc_talk/speaker`, which tells a card the go2rtc address and stream, and whether text can go through Home Assistant |
| `frontend.py` | serves the cards (`frontend/go2rtc-talk-card.js`, built from `cards/`) to every dashboard, tagged with the integration's version |
| `models.py`, `const.py` | run-time data shape; names and timings |

```
card ── go2rtc_talk.claim ──▶ binary_sensor.async_claim ──▶ speaker.claim ──▶ SpeakerTurn
                                                                              │ (on change)
                                 entities update ◀────────────────────────────┤
                                 watchdog starts/stops ◀──────────────────────┘
                                     └─ every 2 s: go2rtc_talkers ── gone? ──▶ SpeakerTurn.clear()

card ── go2rtc_talk.say ──▶ binary_sensor.async_say ──▶ say: claim ─▶ tts.speak on the media player ─▶ release
```

### The cards (`cards/`)

The card files only wire nodes together.

```
src/go2rtc-talk-card.js      entry: registers the cards
src/speaker-tile-card.js     what the cards share: find the speaker, follow who has it,
                             draw the tile, wire presses, stop when the card leaves the screen,
                             and pick the route for spoken text (createSpokenSession)
src/talk-card.js             Talk card: voice session + the clock on the tile
src/phrase-card.js           Phrase card: spoken session + follow-up action
src/reply-card.js            Reply card: reply-dialog, then a spoken session that says the typed text

press ──▶ session ──▶ take-turn ──▶ claim-turn  (who gets the speaker)
              │              └────▶ talk-line ──▶ go2rtc-signal   (the WebRTC line)
              ├── voice:  open-mic, hear-camera (the camera's sound, during a call):
              │             play-incoming + mic-level ──▶ detect-speech ──▶ duck-while-speaking
              │             (settings: read-ducking, live)
              ├── phrase: fetch-tts-clip ──▶ clip-to-track
              └── say (speaker has a media player): say-through-ha, no line at all
hass ──▶ read-speaker-state ─┐
go2rtc ──▶ watch-go2rtc-busy ─┴──▶ pick-*-view ──▶ render-tile
```

| folder | files | job |
|---|---|---|
| `nodes/config/` | read-speaker-config, read-talk-config, read-phrase-config, read-reply-config, editor-schemas | card settings and defaults; the visual editor forms (Home Assistant draws them) |
| `nodes/speaker/` | go2rtc-urls, resolve-speaker, read-speaker-state, sibling-state, read-ducking, claim-turn, say-through-ha, poll-go2rtc-busy, watch-go2rtc-busy | which speaker, who has it, claiming and giving it back, asking Home Assistant to speak |
| `nodes/line/` | go2rtc-signal, talk-line | the WebRTC connection to go2rtc (send, or send and receive for a call) |
| `nodes/audio/` | open-mic, fetch-tts-clip, clip-to-track, play-incoming, hear-camera, mic-level, detect-speech, duck-while-speaking | sound: the microphone, a TTS clip turned into a track, playing the camera's sound during a call, and ducking it while you speak |
| `nodes/session/` | take-turn, session-state, voice-session, phrase-session, say-session | the steps of a talk or a phrase, with clean-up on every path |
| `nodes/view/` | pick-talk-view, pick-phrase-view, describe-busy, describe-error, pick-color | what the tile says and what colour it is |
| `nodes/render/` | render-tile, styles | drawing the tile |
| `nodes/input/` | press-control | tap or hold, on touch, mouse and keyboard |
| `nodes/dialog/` | reply-dialog, clean-reply-text, dialog-styles | the Reply card's pop-up (the browser's own modal, on this screen only) and tidying what was typed |
| `nodes/ha/` | load-ha-elements, fire-action | Home Assistant's tile icon, and running a normal HA action |

## Develop

```
pip install pytest-homeassistant-custom-component ruff
ruff check .
pytest -q          # the integration, and that the shipped card build matches its version

cd cards
npm install
npm test           # config, views, speaker state, sessions and the line, against fakes
npm run build      # bundles cards/src/ into custom_components/go2rtc_talk/frontend/
```

Bump the version in `custom_components/go2rtc_talk/manifest.json`, `cards/package.json` and `cards/src/go2rtc-talk-card.js` together, then rebuild.

## Licence

MIT
