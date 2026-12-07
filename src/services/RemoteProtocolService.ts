/**
 * RemoteProtocolService — Android TV Remote Protocol v2 trên TLS/TCP.
 *   • Cổng 6467: ghép nối (PIN 6 ký tự hex)
 *   • Cổng 6466: điều khiển (chỉ nhận chứng chỉ client đã ghép nối)
 *   • mDNS: `_androidtvremote2._tcp`
 * Không dùng ADB.
 */
import TcpSocket from 'react-native-tcp-socket';
import Zeroconf from 'react-native-zeroconf';
import { Buffer } from 'buffer';
import { Platform } from 'react-native';

import { describeError } from '../utils/errors';

import { Direction, KeyCode } from '../protocol/keycodes';
import { FrameParser } from '../protocol/protobuf';
import {
  ImeState,
  PAIRING_STATUS_OK,
  RemoteIncoming,
  decodePairing,
  decodeRemote,
  pairingConfiguration,
  pairingOption,
  pairingRequest,
  pairingSecret,
  remoteConfigure,
  remoteImeText,
  remoteImeEdit,
  remoteKey,
  remotePingResponse,
  remoteSetActive,
  remoteVoiceBegin,
  remoteVoiceEnd,
  remoteVoicePayload,
} from '../protocol/messages';
import {
  ClientIdentity,
  clientPublicNumbers,
  evenHex,
  getClientIdentity,
  hexToBytes,
  sha256,
} from './CertificateService';

// Đã đối chiếu với thư viện tham chiếu androidtvremote2 (api_port=6466, pair_port=6467)
// và kiểm chứng trên máy chiếu ETOE thật: 6467 nhận client mới, 6466 chỉ nhận client đã ghép nối.
export const PAIRING_PORT = 6467;
export const REMOTE_PORT = 6466;
const SERVICE_TYPE = 'androidtvremote2';

// ───────────────────────────── Kiểu dùng chung ─────────────────────────────

export interface DiscoveredDevice {
  id: string; // host:cổng điều khiển
  name: string;
  host: string;
}

export type ConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

/** Giao diện chung cho thiết bị thật và Demo Mode. */
export interface RemoteController {
  readonly isDemo: boolean;
  readonly state: ConnectionState;
  onState(cb: (s: ConnectionState, err?: string) => void): () => void;
  onIme(cb: (ime: ImeState | null) => void): () => void;
  onVoiceRequest(cb: (sessionId: number) => void): () => void;
  getIme(): ImeState | null;
  connect(): Promise<void>;
  disconnect(): void;
  sendKey(code: number, direction?: Direction): void;
  /** Gửi toàn bộ nội dung ô nhập hiện tại (đồng bộ thời gian thực). */
  /** Chèn chữ tại con trỏ của ô nhập trên máy chiếu */
  sendText(fullText: string): boolean;
  /** Thay toàn bộ nội dung ô nhập (dùng khi xoá / sửa chữ) */
  replaceText(fullText: string): boolean;
  sendEnter(): void;
  /** Thay vùng chữ [start,end) của ô nhập trên máy chiếu bằng `text` (chèn: start=end; xoá: text='') */
  editRange(text: string, start: number, end: number): boolean;
  /** Chỉ để thử nghiệm: gửi một RemoteImeBatchEdit tuỳ biến */
  debugEdit?(text: string, start: number, end: number, insert: boolean): void;
  onDebug?(cb: (lines: string[]) => void): () => void;
  sendBackspace(): void;
  voiceBegin(sessionId: number): void;
  voicePayload(sessionId: number, pcm: Uint8Array): void;
  voiceEnd(sessionId: number): void;
}

// ───────────────────────────── Khám phá mDNS ─────────────────────────────

export class DiscoveryService {
  private zc = new Zeroconf();
  private found = new Map<string, DiscoveredDevice>();
  private listener?: (list: DiscoveredDevice[]) => void;
  private running = false;

  start(onChange: (list: DiscoveredDevice[]) => void): void {
    this.listener = onChange;
    this.found.clear();
    if (this.running) return;
    this.running = true;

    this.zc.on('resolved', (svc: any) => {
      const addrs: string[] = svc.addresses ?? [];
      const host = addrs.find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a)) ?? svc.host;
      if (!host) return;
      const id = `${host}:${REMOTE_PORT}`;
      this.found.set(id, {
        id,
        host,
        name: String(svc.name ?? host).replace(/\._androidtvremote2.*$/, ''),
      });
      this.listener?.([...this.found.values()]);
    });
    this.zc.on('remove', (name: string) => {
      for (const [k, v] of this.found) if (v.name === name) this.found.delete(k);
      this.listener?.([...this.found.values()]);
    });
    this.zc.on('error', () => {
      /* mDNS có thể lỗi khi chưa cấp quyền mạng nội bộ — bỏ qua, vẫn có nhập IP tay */
    });
    try {
      this.zc.scan(SERVICE_TYPE, 'tcp', 'local.');
    } catch {
      this.running = false;
    }
  }

  stop(): void {
    this.listener = undefined;
    if (!this.running) return;
    this.running = false;
    try {
      this.zc.stop();
      this.zc.removeAllListeners();
    } catch {
      /* noop */
    }
  }
}

// ───────────────────────────── Ghép nối (6467) ─────────────────────────────

type TlsSocket = ReturnType<typeof TcpSocket.connectTLS>;

function openTls(host: string, port: number, id: ClientIdentity): Promise<TlsSocket> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const options = {
      host,
      port,
      tls: true,
      // Chứng chỉ máy chiếu là tự ký → không kiểm tra chuỗi CA.
      rejectUnauthorized: false,
      cert: id.cert,
      key: id.key,
    } as any;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          socket.destroy();
        } catch {}
        reject(new Error('Hết thời gian kết nối tới máy chiếu'));
      }
    }, 8000);
    const socket = TcpSocket.connectTLS(options, () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('error', (e: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Kết nối TLS tới ${host}:${port} lỗi: ${describeError(e)}`));
    });
  });
}

export class PairingSession {
  private socket?: TlsSocket;
  private parser = new FrameParser();
  private identity?: ClientIdentity;
  private serverNumbers?: { modulusHex: string; exponentHex: string };
  private waiters: Array<(m: ReturnType<typeof decodePairing>) => void> = [];
  private queue: Array<ReturnType<typeof decodePairing>> = [];
  private closedError?: Error;

  constructor(private host: string, private clientName = 'ETOE Remote') {}

  /** Bước 1 → máy chiếu hiện mã PIN 6 ký tự trên màn hình. */
  async begin(onGeneratingCert?: () => void): Promise<void> {
    let stage = 'tạo chứng chỉ';
    try {
      await this.beginInner(onGeneratingCert, (s) => (stage = s));
    } catch (e) {
      this.close();
      throw new Error(`[${stage}] ${describeError(e)}`);
    }
  }

  private async beginInner(
    onGeneratingCert: (() => void) | undefined,
    setStage: (s: string) => void
  ): Promise<void> {
    this.identity = await getClientIdentity(onGeneratingCert);
    setStage(`kết nối TLS cổng ${PAIRING_PORT}`);
    this.socket = await openTls(this.host, PAIRING_PORT, this.identity);

    this.socket.on('data', (data: any) => {
      const bytes = typeof data === 'string' ? Buffer.from(data, 'binary') : data;
      for (const payload of this.parser.push(bytes)) {
        const msg = decodePairing(payload);
        const w = this.waiters.shift();
        if (w) w(msg);
        else this.queue.push(msg);
      }
    });
    const fail = (e?: Error) => {
      this.closedError = e ?? new Error('Máy chiếu đã đóng kết nối ghép nối');
      this.waiters.splice(0).forEach((w) => w({} as any));
    };
    this.socket.on('error', (e: unknown) => fail(new Error(describeError(e))));
    this.socket.on('close', () => fail());

    setStage('đọc chứng chỉ máy chiếu');
    const peer: any = await (this.socket as any).getPeerCertificate();
    if (!peer?.modulus || !peer?.exponent) {
      throw new Error('Không đọc được chứng chỉ của máy chiếu');
    }
    this.serverNumbers = {
      modulusHex: evenHex(peer.modulus),
      exponentHex: evenHex(peer.exponent),
    };

    setStage('gửi yêu cầu ghép nối');
    this.write(pairingRequest(this.clientName));
    const ack = await this.next();
    this.assertOk(ack);
    if (!ack.hasRequestAck) throw new Error('Máy chiếu không chấp nhận yêu cầu ghép nối');

    setStage('thương lượng cấu hình');
    this.write(pairingOption());
    const opt = await this.next();
    this.assertOk(opt);
    this.write(pairingConfiguration());
    const cfg = await this.next();
    this.assertOk(cfg);
    if (!cfg.hasConfigurationAck) throw new Error('Cấu hình ghép nối bị từ chối');
  }

  /** Bước 2 → nhập mã PIN 6 ký tự hex hiển thị trên máy chiếu. */
  async finish(code: string): Promise<void> {
    if (!this.identity || !this.serverNumbers) throw new Error('Phiên ghép nối chưa bắt đầu');
    const hex = code.trim().toUpperCase();
    if (!/^[0-9A-F]{6}$/.test(hex)) throw new Error('Mã PIN gồm đúng 6 ký tự 0-9 / A-F');

    const client = clientPublicNumbers(this.identity);
    const codeBytes = hexToBytes(hex);
    const secret = sha256([
      hexToBytes(client.modulusHex),
      hexToBytes(client.exponentHex),
      hexToBytes(this.serverNumbers.modulusHex),
      hexToBytes(this.serverNumbers.exponentHex),
      codeBytes.subarray(1),
    ]);
    if (secret[0] !== codeBytes[0]) {
      throw new Error('Mã PIN không đúng, hãy kiểm tra lại trên màn hình máy chiếu');
    }

    this.write(pairingSecret(secret));
    const secretAck = await this.next();
    if (secretAck.status !== PAIRING_STATUS_OK || !secretAck.hasSecretAck) {
      throw new Error('Máy chiếu từ chối mã PIN');
    }
    this.close();
  }

  close(): void {
    try {
      this.socket?.destroy();
    } catch {}
    this.socket = undefined;
  }

  private assertOk(m: ReturnType<typeof decodePairing>) {
    if (m.status !== PAIRING_STATUS_OK) {
      throw new Error(`Máy chiếu trả lỗi ghép nối (mã ${m.status ?? '?'})`);
    }
  }

  private write(b: Uint8Array) {
    this.socket?.write(Buffer.from(b));
  }

  private next(): Promise<ReturnType<typeof decodePairing>> {
    return new Promise((resolve, reject) => {
      const q = this.queue.shift();
      if (q) return resolve(q);
      if (this.closedError) return reject(this.closedError);
      const timer = setTimeout(() => reject(new Error('Máy chiếu không phản hồi')), 60000);
      this.waiters.push((m) => {
        clearTimeout(timer);
        if (this.closedError && m.status === undefined) reject(this.closedError);
        else resolve(m);
      });
    });
  }
}

// ───────────────────────────── Điều khiển (6466) ─────────────────────────────

type Listener<T> = (v: T) => void;

export class RemoteSession implements RemoteController {
  readonly isDemo = false;
  state: ConnectionState = 'idle';

  private socket?: TlsSocket;
  private parser = new FrameParser();
  private ime: ImeState | null = null;
  private stateCbs = new Set<(s: ConnectionState, err?: string) => void>();
  private imeCbs = new Set<Listener<ImeState | null>>();
  private voiceCbs = new Set<Listener<number>>();
  private wantConnected = false;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private attempts = 0;

  constructor(private host: string, private port = REMOTE_PORT) {}

  onState(cb: (s: ConnectionState, err?: string) => void) {
    this.stateCbs.add(cb);
    return () => {
      this.stateCbs.delete(cb);
    };
  }
  onIme(cb: Listener<ImeState | null>) {
    this.imeCbs.add(cb);
    return () => {
      this.imeCbs.delete(cb);
    };
  }
  onVoiceRequest(cb: Listener<number>) {
    this.voiceCbs.add(cb);
    return () => {
      this.voiceCbs.delete(cb);
    };
  }
  getIme() {
    return this.ime;
  }

  private setState(s: ConnectionState, err?: string) {
    this.state = s;
    this.stateCbs.forEach((cb) => cb(s, err));
  }

  async connect(): Promise<void> {
    this.wantConnected = true;
    this.setState(this.attempts > 0 ? 'reconnecting' : 'connecting');
    const id = await getClientIdentity();
    const socket = await openTls(this.host, this.port, id);
    this.socket = socket;
    this.parser = new FrameParser();

    let ready = false;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Máy chiếu không hoàn tất bắt tay — có thể chưa ghép nối')),
        8000
      );
      socket.on('data', (data: any) => {
        const bytes = typeof data === 'string' ? Buffer.from(data, 'binary') : data;
        let frames: Uint8Array[];
        try {
          frames = this.parser.push(bytes);
        } catch {
          return;
        }
        for (const f of frames) {
          let msg: RemoteIncoming;
          try {
            msg = decodeRemote(f);
          } catch {
            continue;
          }
          this.handle(msg);
          if (msg.kind === 'start' && !ready) {
            ready = true;
            clearTimeout(timer);
            resolve();
          }
        }
      });
      socket.on('error', (e: unknown) => {
        clearTimeout(timer);
        if (!ready) reject(new Error(describeError(e)));
        else this.onDropped(describeError(e));
      });
      socket.on('close', () => {
        clearTimeout(timer);
        if (!ready) reject(new Error('Máy chiếu đã đóng kết nối (có thể cần ghép nối lại)'));
        else this.onDropped();
      });
    });

    this.attempts = 0;
    this.setState('connected');
  }

  private dbg: string[] = [];
  private dbgCbs = new Set<(l: string[]) => void>();
  private log(line: string) {
    this.dbg = [...this.dbg.slice(-11), line];
    this.dbgCbs.forEach((cb) => cb(this.dbg));
  }
  onDebug(cb: (l: string[]) => void) {
    this.dbgCbs.add(cb);
    cb(this.dbg);
    return () => void this.dbgCbs.delete(cb);
  }
  editRange(text: string, start: number, end: number): boolean {
    const ime = this.ime ?? { imeCounter: 1, fieldCounter: 1, value: '' };
    this.log(`→ "${text}" ${start}..${end}`);
    return this.write(remoteImeEdit(ime.imeCounter, ime.fieldCounter, text, start, end, true));
  }
  debugEdit(text: string, start: number, end: number, insert: boolean) {
    const ime = this.ime ?? { imeCounter: 1, fieldCounter: 1, value: '' };
    this.log(`→ "${text}" ${start}..${end} ins=${insert ? 1 : 0} c=${ime.imeCounter}/${ime.fieldCounter}${this.ime ? '' : ' (mặc định)'}`);
    this.write(remoteImeEdit(ime.imeCounter, ime.fieldCounter, text, start, end, insert));
  }

  private handle(msg: RemoteIncoming) {
    if (msg.kind === 'ime' || msg.kind === 'imeShow') {
      this.log(`← ${msg.kind} c=${msg.state.imeCounter}/${msg.state.fieldCounter} "${msg.state.value}"`);
    } else if (msg.kind === 'imeBatch') {
      this.log(`← imeBatch c=${msg.imeCounter}/${msg.fieldCounter}`);
    } else if (msg.kind === 'unknown') {
      this.log(`← msg#${msg.field}`);
    }
    switch (msg.kind) {
      case 'configure':
        this.write(
          remoteConfigure(Platform.OS === 'ios' ? 'iPhone' : 'Android', 'ETOE Remote', 'com.etoe.remote')
        );
        break;
      case 'setActive':
        this.write(remoteSetActive());
        break;
      case 'ping':
        this.write(remotePingResponse(msg.val1));
        break;
      case 'ime':
      case 'imeShow':
        this.ime = msg.state;
        this.imeCbs.forEach((cb) => cb(this.ime));
        break;
      case 'imeBatch':
        if (this.ime) {
          this.ime = { ...this.ime, imeCounter: msg.imeCounter, fieldCounter: msg.fieldCounter };
        }
        break;
      case 'voiceBegin':
        this.voiceCbs.forEach((cb) => cb(msg.sessionId));
        break;
      default:
        break;
    }
  }

  private onDropped(err?: string) {
    this.socket = undefined;
    this.ime = null;
    this.imeCbs.forEach((cb) => cb(null));
    if (!this.wantConnected) return;
    this.setState('reconnecting', err);
    const delay = Math.min(1000 * 2 ** this.attempts, 10000);
    this.attempts++;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.connect().catch((e: unknown) => this.onDropped(describeError(e)));
    }, delay);
  }

  disconnect(): void {
    this.wantConnected = false;
    clearTimeout(this.reconnectTimer);
    try {
      this.socket?.destroy();
    } catch {}
    this.socket = undefined;
    this.setState('disconnected');
  }

  private write(b: Uint8Array): boolean {
    if (!this.socket) return false;
    try {
      this.socket.write(Buffer.from(b));
      return true;
    } catch {
      return false;
    }
  }

  sendKey(code: number, direction: Direction = Direction.SHORT) {
    this.write(remoteKey(code, direction));
  }

  sendText(fullText: string): boolean {
    // Nếu TV chưa báo ô nhập liệu, vẫn gửi thử với bộ đếm mặc định (nhiều máy bỏ qua báo trước).
    const ime = this.ime ?? { imeCounter: 1, fieldCounter: 1, value: '' };
    return this.write(remoteImeText(ime.imeCounter, ime.fieldCounter, fullText));
  }
  replaceText(fullText: string): boolean {
    const ime = this.ime ?? { imeCounter: 1, fieldCounter: 1, value: '' };
    return this.write(remoteImeText(ime.imeCounter, ime.fieldCounter, fullText, false));
  }
  sendEnter() {
    this.sendKey(KeyCode.ENTER);
  }
  sendBackspace() {
    this.sendKey(KeyCode.DEL);
  }

  voiceBegin(sessionId: number) {
    this.write(remoteVoiceBegin(sessionId));
  }
  voicePayload(sessionId: number, pcm: Uint8Array) {
    this.write(remoteVoicePayload(sessionId, pcm));
  }
  voiceEnd(sessionId: number) {
    this.write(remoteVoiceEnd(sessionId));
  }
}

// ───────────────────────────── Demo Mode ─────────────────────────────

export class DemoSession implements RemoteController {
  readonly isDemo = true;
  state: ConnectionState = 'connected';
  /** Nhật ký thao tác — hiển thị cho người dùng thấy mỗi lần bấm. */
  lastAction = '';
  private logCbs = new Set<Listener<string>>();
  private stateCbs = new Set<(s: ConnectionState, err?: string) => void>();
  private imeCbs = new Set<Listener<ImeState | null>>();
  private ime: ImeState | null = { imeCounter: 1, fieldCounter: 1, value: '' };

  onLog(cb: Listener<string>) {
    this.logCbs.add(cb);
    return () => {
      this.logCbs.delete(cb);
    };
  }
  private log(s: string) {
    this.lastAction = s;
    this.logCbs.forEach((cb) => cb(s));
  }
  onState(cb: (s: ConnectionState, err?: string) => void) {
    this.stateCbs.add(cb);
    return () => {
      this.stateCbs.delete(cb);
    };
  }
  onIme(cb: Listener<ImeState | null>) {
    this.imeCbs.add(cb);
    return () => {
      this.imeCbs.delete(cb);
    };
  }
  onVoiceRequest(_cb: Listener<number>) {
    return () => undefined;
  }
  getIme() {
    return this.ime;
  }
  async connect() {
    this.state = 'connected';
    this.stateCbs.forEach((cb) => cb('connected'));
  }
  disconnect() {
    this.state = 'disconnected';
  }
  sendKey(code: number, direction: Direction = Direction.SHORT) {
    const name =
      (Object.entries(KeyCode).find(([, v]) => v === code)?.[0] as string | undefined) ?? `#${code}`;
    this.log(`Gửi phím ${name}${direction === Direction.SHORT ? '' : ' (giữ)'}`);
  }
  sendText(fullText: string) {
    this.log(`Gõ vào máy chiếu: "${fullText}"`);
    return true;
  }
  replaceText(fullText: string) {
    this.log(`Thay nội dung: "${fullText}"`);
    return true;
  }
  editRange(text: string, start: number, end: number) {
    this.log(`Sửa chữ [${start},${end}) → "${text}"`);
    return true;
  }
  sendEnter() {
    this.log('Gửi Enter / Tìm kiếm');
  }
  sendBackspace() {
    this.log('Gửi Backspace');
  }
  voiceBegin(id: number) {
    this.log(`Bắt đầu luồng giọng nói #${id}`);
  }
  voicePayload(_id: number, _pcm: Uint8Array) {}
  voiceEnd(id: number) {
    this.log(`Kết thúc luồng giọng nói #${id}`);
  }
}
