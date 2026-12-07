import { KeyCode } from './keycodes';

/**
 * Ánh xạ phím trên giao diện → mã phím Android. Mỗi dòng máy chiếu ETOE có thể xử lý
 * hơi khác nhau; nếu một phím không phản ứng, chỉ cần đổi mã tại đây.
 */
export const KEYMAP = {
  power: KeyCode.POWER,
  tv: KeyCode.TV,
  home: KeyCode.HOME,
  source: KeyCode.TV_INPUT, // hộp chọn nguồn vào
  input: 243, // KEYCODE_TV_INPUT_HDMI_1
  apps: KeyCode.ALL_APPS,
  back: KeyCode.BACK,
  exit: KeyCode.ESCAPE,
  sleep: KeyCode.SLEEP,
  mute: KeyCode.VOLUME_MUTE,
  menu: KeyCode.MENU,
  volUp: KeyCode.VOLUME_UP,
  volDown: KeyCode.VOLUME_DOWN,
  chUp: KeyCode.CHANNEL_UP,
  chDown: KeyCode.CHANNEL_DOWN,
} as const;
