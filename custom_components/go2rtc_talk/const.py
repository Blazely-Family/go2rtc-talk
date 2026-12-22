"""const: names and timings shared by every part of go2rtc Talk. No logic."""

DOMAIN = "go2rtc_talk"

# Config entry (one go2rtc server)
CONF_SERVER_URL = "server_url"  # how Home Assistant reaches go2rtc, e.g. http://10.0.0.5:1984
CONF_BROWSER_URL = "browser_url"  # how dashboards reach go2rtc, e.g. https://go2rtc.example.lan:8443

# Config subentry (one speaker: a go2rtc stream that can play sound on a camera)
SUBENTRY_SPEAKER = "speaker"
CONF_STREAM = "stream"
CONF_CAMERA = "camera"  # optional camera entity: the speaker device sits under the camera's device
CONF_MEDIA_PLAYER = "media_player"  # optional: the camera's speaker as a Home Assistant media player

# Kinds of turn on a speaker
KIND_VOICE = "voice"
KIND_PHRASE = "phrase"
KINDS = [KIND_VOICE, KIND_PHRASE]

# Watchdog: once a claim is this old with no talker connected to go2rtc, it is freed.
CONNECT_GRACE_S = 10
WATCH_INTERVAL_S = 2
# No turn lasts longer than this, whatever the card says.
MAX_TURN_S = 30 * 60

SERVICE_CLAIM = "claim"
SERVICE_RELEASE = "release"
SERVICE_SAY = "say"
ATTR_CLIENT_ID = "client_id"
ATTR_FROM = "from"
ATTR_KIND = "kind"
ATTR_MESSAGE = "message"
ATTR_TTS_ENGINE = "tts_engine"
ATTR_LANGUAGE = "language"
ATTR_OPTIONS = "options"

WS_SPEAKER_INFO = f"{DOMAIN}/speaker"

# Ducking: while someone talks, the Talk card turns the camera's sound down on their screen, for
# cameras that send the talker's own voice back (no echo cancelling of their own). These are the
# speaker's setting entities and their starting values; the card reads them live.
KEY_DUCK = "duck"  # switch: duck this speaker's camera sound while you talk
KEY_DUCK_HOLD = "duck_hold"  # number, ms: how long to stay down after you stop speaking
KEY_DUCK_LEVEL = "duck_level"  # number, %: the camera's volume while ducked
KEY_DUCK_TRIGGER = "duck_trigger"  # number, dB: how loud your mic must be to count as speaking
DUCK_HOLD_MS = 600
DUCK_LEVEL_PCT = 10
DUCK_TRIGGER_DB = -40
