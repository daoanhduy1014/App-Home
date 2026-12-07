/**
 * Message của Android TV Remote Protocol v2 (pairing + remote).
 * Số hiệu trường lấy theo tài liệu reverse-engineering công khai của giao thức.
 */
import {
  Field,
  Writer,
  frame,
  getBytes,
  getInt,
  getMessage,
  getString,
  readFields,
} from './protobuf';
import { Direction } from './keycodes';

// ───────────────────────── Pairing (cổng 6467) ─────────────────────────

export const PAIRING_STATUS_OK = 200;

export const EncodingType = { HEXADECIMAL: 3 } as const;
export const RoleType = { INPUT: 1 } as const;

export interface PairingMessage {
  protocolVersion?: number;
  status?: number;
  hasRequestAck: boolean;
  hasOption: boolean;
  hasConfigurationAck: boolean;
  secretAck?: Uint8Array;
  hasSecretAck: boolean;
}

function pairingEnvelope(body: (w: Writer) => void): Uint8Array {
  const w = new Writer().int(1, 2).int(2, PAIRING_STATUS_OK);
  body(w);
  return frame(w.finish());
}

export const pairingRequest = (clientName: string, serviceName = 'atvremote') =>
  pairingEnvelope((w) =>
    w.message(10, new Writer().string(1, serviceName).string(2, clientName))
  );

export const pairingOption = () =>
  pairingEnvelope((w) =>
    w.message(
      20,
      new Writer()
        .message(1, new Writer().int(1, EncodingType.HEXADECIMAL).int(2, 6))
        .int(3, RoleType.INPUT)
    )
  );

export const pairingConfiguration = () =>
  pairingEnvelope((w) =>
    w.message(
      30,
      new Writer()
        .message(1, new Writer().int(1, EncodingType.HEXADECIMAL).int(2, 6))
        .int(2, RoleType.INPUT)
    )
  );

export const pairingSecret = (secret: Uint8Array) =>
  pairingEnvelope((w) => w.message(40, new Writer().bytes(1, secret)));

export function decodePairing(payload: Uint8Array): PairingMessage {
  const f = readFields(payload);
  const ack = getMessage(f, 41);
  return {
    protocolVersion: getInt(f, 1),
    status: getInt(f, 2),
    hasRequestAck: getBytes(f, 11) !== undefined,
    hasOption: getBytes(f, 20) !== undefined,
    hasConfigurationAck: getBytes(f, 31) !== undefined,
    hasSecretAck: ack !== undefined,
    secretAck: ack ? getBytes(ack, 1) : undefined,
  };
}

// ───────────────────────── Remote (cổng 6466) ─────────────────────────

export interface ImeState {
  /** app_info.counter */
  imeCounter: number;
  /** text_field_status.counter_field */
  fieldCounter: number;
  value: string;
}

export type RemoteIncoming =
  | { kind: 'configure' }
  | { kind: 'setActive' }
  | { kind: 'start'; started: boolean }
  | { kind: 'ping'; val1: number }
  | { kind: 'error' }
  | { kind: 'ime'; state: ImeState }
  | { kind: 'imeBatch'; imeCounter: number; fieldCounter: number }
  | { kind: 'imeShow'; state: ImeState }
  | { kind: 'voiceBegin'; sessionId: number }
  | { kind: 'voiceEnd'; sessionId: number }
  | { kind: 'volume'; level: number; max: number; muted: boolean }
  | { kind: 'unknown'; field: number };

export const remoteConfigure = (model: string, vendor: string, app: string) =>
  frame(
    new Writer()
      .message(
        1,
        new Writer().int(1, 622).message(
          2,
          new Writer()
            .string(1, model)
            .string(2, vendor)
            .int(3, 1)
            .string(4, '1')
            .string(5, app)
            .string(6, '1.0.0')
        )
      )
      .finish()
  );

export const remoteSetActive = () =>
  frame(new Writer().message(2, new Writer().int(1, 622)).finish());

export const remotePingResponse = (val1: number) =>
  frame(new Writer().message(9, new Writer().int(1, val1)).finish());

export const remoteKey = (keyCode: number, direction: Direction = Direction.SHORT) =>
  frame(
    new Writer()
      .message(10, new Writer().int(1, keyCode).int(2, direction))
      .finish()
  );

/** RemoteImeBatchEdit tuỳ biến đầy đủ (dùng để thử nghiệm). */
export const remoteImeEdit = (
  imeCounter: number,
  fieldCounter: number,
  text: string,
  start: number,
  end: number,
  insert: boolean
) => {
  const edit = new Writer();
  if (insert) edit.int(1, 1);
  edit.message(2, new Writer().int(1, start).int(2, end).string(3, text));
  return frame(
    new Writer()
      .message(21, new Writer().int(1, imeCounter).int(2, fieldCounter).message(3, edit))
      .finish()
  );
};

/** Chèn / thay nội dung ô nhập, con trỏ ở cuối chữ. */
export const remoteImeText = (
  imeCounter: number,
  fieldCounter: number,
  text: string,
  /** true: chèn tại con trỏ · false: thay toàn bộ nội dung ô nhập */
  insert = true
) => remoteImeEdit(imeCounter, fieldCounter, text, text.length, text.length, insert);

export const remoteVoiceBegin = (sessionId: number) =>
  frame(
    new Writer()
      .message(30, new Writer().int(1, sessionId).message(2, new Writer()))
      .finish()
  );

export const remoteVoicePayload = (sessionId: number, samples: Uint8Array) =>
  frame(
    new Writer()
      .message(31, new Writer().int(1, sessionId).bytes(2, samples))
      .finish()
  );

export const remoteVoiceEnd = (sessionId: number) =>
  frame(new Writer().message(32, new Writer().int(1, sessionId)).finish());

export const remoteAppLink = (url: string) =>
  frame(new Writer().message(90, new Writer().string(1, url)).finish());

function decodeImeState(appInfo: Field[] | undefined, tf: Field[] | undefined): ImeState {
  return {
    imeCounter: (appInfo && getInt(appInfo, 1)) ?? 0,
    fieldCounter: (tf && getInt(tf, 1)) ?? 0,
    value: (tf && getString(tf, 2)) ?? '',
  };
}

export function decodeRemote(payload: Uint8Array): RemoteIncoming {
  const f = readFields(payload);
  const first = f[0]?.n ?? 0;

  if (getBytes(f, 1)) return { kind: 'configure' };
  if (getBytes(f, 2)) return { kind: 'setActive' };
  if (getBytes(f, 3)) return { kind: 'error' };

  const ping = getMessage(f, 8);
  if (ping) return { kind: 'ping', val1: getInt(ping, 1) ?? 0 };

  const ime = getMessage(f, 20);
  if (ime) {
    return {
      kind: 'ime',
      state: decodeImeState(getMessage(ime, 1), getMessage(ime, 2)),
    };
  }

  const batch = getMessage(f, 21);
  if (batch) {
    return {
      kind: 'imeBatch',
      imeCounter: getInt(batch, 1) ?? 0,
      fieldCounter: getInt(batch, 2) ?? 0,
    };
  }

  const show = getMessage(f, 22);
  if (show) {
    return { kind: 'imeShow', state: decodeImeState(undefined, getMessage(show, 2)) };
  }

  const vb = getMessage(f, 30);
  if (vb) return { kind: 'voiceBegin', sessionId: getInt(vb, 1) ?? 0 };

  const ve = getMessage(f, 32);
  if (ve) return { kind: 'voiceEnd', sessionId: getInt(ve, 1) ?? 0 };

  const start = getMessage(f, 40);
  if (start) return { kind: 'start', started: getInt(start, 1) === 1 };

  const vol = getMessage(f, 50);
  if (vol) {
    return {
      kind: 'volume',
      max: getInt(vol, 6) ?? 100,
      level: getInt(vol, 7) ?? 0,
      muted: getInt(vol, 8) === 1,
    };
  }

  return { kind: 'unknown', field: first };
}
