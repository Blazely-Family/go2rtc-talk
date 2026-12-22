/**
 * editor-schemas: the visual editor forms for the cards, in Home Assistant's own form format
 * (returned from getConfigForm, so HA draws the editor; no editor code of our own).
 * In:  nothing
 * Out: TALK_FORM, PHRASE_FORM, REPLY_FORM  ({ schema, computeLabel })
 */
const SPEAKER_FIELDS = [
  { name: "entity", selector: { entity: { filter: { integration: "go2rtc_talk", domain: "binary_sensor" } } } },
  {
    name: "",
    type: "expandable",
    title: "Without the integration",
    schema: [
      { name: "url", selector: { text: {} } },
      { name: "stream", selector: { text: {} } },
    ],
  },
];

const LOOK_FIELDS = [
  { name: "name", selector: { text: {} } },
  { name: "icon", selector: { icon: {} } },
  { name: "color", selector: { ui_color: {} } },
];

const LABELS = {
  entity: "Speaker (go2rtc Talk)",
  url: "go2rtc address, as this browser reaches it",
  stream: "go2rtc stream with the camera's speaker",
  name: "Name",
  icon: "Icon",
  color: "Colour",
  press: "How to talk",
  listen: "Hear the camera while talking (on this screen only)",
  noise_suppression: "Clean background noise from the microphone (turn off if voices sound robotic)",
  max_seconds: "Stop by itself after (seconds, 0 = never)",
  message: "Words to speak",
  tts_engine: "Text-to-speech",
  language: "Language (optional)",
  label: "Second line",
  after_action: "Then do",
  title: "Pop-up heading",
  placeholder: "Hint in the empty box",
  send_label: "Send button",
  max_length: "Longest message (characters)",
};

const computeLabel = (field) => LABELS[field.name] || field.name;

export const TALK_FORM = {
  schema: [
    ...SPEAKER_FIELDS,
    ...LOOK_FIELDS,
    {
      name: "press",
      selector: {
        select: {
          mode: "list",
          options: [
            { value: "tap", label: "Tap to start, tap to stop (two-way)" },
            { value: "hold", label: "Hold to talk (walkie-talkie)" },
          ],
        },
      },
    },
    { name: "listen", default: true, selector: { boolean: {} } },
    { name: "noise_suppression", default: true, selector: { boolean: {} } },
    { name: "max_seconds", selector: { number: { min: 0, max: 3600, step: 10, mode: "box" } } },
  ],
  computeLabel,
};

export const PHRASE_FORM = {
  schema: [
    ...SPEAKER_FIELDS,
    { name: "message", required: true, selector: { text: { multiline: true } } },
    { name: "tts_engine", required: true, selector: { entity: { filter: { domain: "tts" } } } },
    { name: "language", selector: { text: {} } },
    ...LOOK_FIELDS,
    { name: "label", selector: { text: {} } },
    { name: "after_action", selector: { ui_action: {} } },
  ],
  computeLabel,
};

export const REPLY_FORM = {
  schema: [
    ...SPEAKER_FIELDS,
    { name: "tts_engine", required: true, selector: { entity: { filter: { domain: "tts" } } } },
    { name: "language", selector: { text: {} } },
    ...LOOK_FIELDS,
    { name: "label", selector: { text: {} } },
    {
      name: "",
      type: "expandable",
      title: "Pop-up",
      schema: [
        { name: "title", selector: { text: {} } },
        { name: "placeholder", selector: { text: {} } },
        { name: "send_label", selector: { text: {} } },
        { name: "max_length", selector: { number: { min: 10, max: 1000, step: 10, mode: "box" } } },
      ],
    },
  ],
  computeLabel,
};
