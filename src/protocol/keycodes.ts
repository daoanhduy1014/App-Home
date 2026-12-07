/** Mã phím Android (KeyEvent) dùng với RemoteKeyInject. */
export const KeyCode = {
  POWER: 26,
  HOME: 3,
  BACK: 4,
  MENU: 82,
  SEARCH: 84,
  VOICE_ASSIST: 231,
  ASSIST: 219,
  DPAD_UP: 19,
  DPAD_DOWN: 20,
  DPAD_LEFT: 21,
  DPAD_RIGHT: 22,
  DPAD_CENTER: 23,
  ENTER: 66,
  DEL: 67,
  VOLUME_UP: 24,
  VOLUME_DOWN: 25,
  VOLUME_MUTE: 164,
  CHANNEL_UP: 166,
  CHANNEL_DOWN: 167,
  TV: 170,
  TV_INPUT: 178,
  GUIDE: 172,
  SETTINGS: 176,
  ALL_APPS: 284,
  SLEEP: 223,
  ESCAPE: 111,
  NUM_0: 7,
} as const;

export type KeyCodeName = keyof typeof KeyCode;

/** Phím số 0-9 → KEYCODE_0..9 */
export const numKey = (digit: number): number => KeyCode.NUM_0 + digit;

export enum Direction {
  UNKNOWN = 0,
  START_LONG = 1,
  END_LONG = 2,
  SHORT = 3,
}
