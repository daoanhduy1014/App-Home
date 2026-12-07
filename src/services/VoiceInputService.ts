/**
 * VoiceInputService — tìm kiếm bằng giọng nói trên máy chiếu.
 *
 * Luồng chính : gửi KEYCODE_SEARCH → máy chiếu mở Assistant và gửi RemoteVoiceBegin →
 *               thu PCM 16 kHz / mono / 16-bit từ micro iPhone → đẩy RemoteVoicePayload.
 * Dự phòng    : nếu máy chiếu không mở luồng audio trong vài giây, nhận diện giọng nói
 *               ngay trên iPhone (vi-VN) rồi điền chữ vào ô tìm kiếm và bấm Enter.
 */
import AudioRecord from 'react-native-live-audio-stream';
import Voice from '@react-native-voice/voice';
import { PermissionsAndroid, Platform } from 'react-native';
import { Buffer } from 'buffer';

import { KeyCode } from '../protocol/keycodes';
import type { RemoteController } from './RemoteProtocolService';

export type VoiceMode = 'idle' | 'waiting' | 'streaming' | 'fallback';

export interface VoiceHooks {
  onMode(mode: VoiceMode): void;
  /** 0..1 — biên độ âm thanh, dùng cho hiệu ứng sóng âm */
  onLevel(level: number): void;
  onTranscript(text: string, final: boolean): void;
  onError(message: string): void;
}

const WAIT_FOR_TV_MS = 3000;
const LOCALE = 'vi-VN';

export class VoiceInputService {
  private mode: VoiceMode = 'idle';
  private sessionId = 0;
  private waitTimer?: ReturnType<typeof setTimeout>;
  private unsubVoice?: () => void;
  private recorderReady = false;
  private lastText = '';
  private sentFallback = false;

  constructor(private ctl: RemoteController, private hooks: VoiceHooks) {}

  get active(): boolean {
    return this.mode !== 'idle';
  }

  async start(): Promise<void> {
    if (this.mode !== 'idle') return;
    if (!(await this.ensureMicPermission())) {
      this.hooks.onError('Cần cấp quyền micro để tìm kiếm bằng giọng nói');
      return;
    }
    this.setMode('waiting');
    this.lastText = '';
    this.sentFallback = false;

    this.unsubVoice = this.ctl.onVoiceRequest((id) => this.beginStreaming(id));
    // Phím Assistant/Search → máy chiếu mở thanh tìm kiếm giọng nói.
    this.ctl.sendKey(KeyCode.SEARCH);

    if (this.ctl.isDemo) {
      this.waitTimer = setTimeout(() => this.beginStreaming(1), 400);
    } else {
      this.waitTimer = setTimeout(() => void this.beginFallback(), WAIT_FOR_TV_MS);
    }
  }

  async stop(): Promise<void> {
    clearTimeout(this.waitTimer);
    this.unsubVoice?.();
    this.unsubVoice = undefined;

    if (this.mode === 'streaming') {
      try {
        await AudioRecord.stop();
      } catch {}
      this.ctl.voiceEnd(this.sessionId);
    } else if (this.mode === 'fallback') {
      try {
        await Voice.stop(); // kết quả cuối cùng về qua onSpeechResults → gửi sang máy chiếu
      } catch {}
      // giữ mode 'fallback' tới khi nhận kết quả (hoặc hết 2.5s)
      setTimeout(() => this.finishFallback(), 2500);
      return;
    }
    this.setMode('idle');
    this.hooks.onLevel(0);
  }

  // ─────────────── Luồng audio qua socket ───────────────

  private beginStreaming(sessionId: number) {
    if (this.mode !== 'waiting') return;
    clearTimeout(this.waitTimer);
    this.sessionId = sessionId;
    this.setMode('streaming');

    if (!this.recorderReady) {
      AudioRecord.init({
        sampleRate: 16000,
        channels: 1,
        bitsPerSample: 16,
        audioSource: 6, // VOICE_RECOGNITION (Android)
        wavFile: '', // chỉ stream, không ghi file
        bufferSize: 3200, // ~100 ms
      });
      AudioRecord.on('data', (ev: unknown) => this.onAudio(ev));
      this.recorderReady = true;
    }
    this.ctl.voiceBegin(sessionId);
    try {
      AudioRecord.start();
    } catch (e) {
      this.hooks.onError('Không mở được micro: ' + String(e));
      void this.stop();
    }
  }

  /** Sự kiện 'data' có thể là chuỗi base64 hoặc object bọc chuỗi (tuỳ kiến trúc RN). */
  private decodeAudio(ev: unknown): Uint8Array | null {
    let v: unknown = ev;
    if (v && typeof v === 'object' && !(v instanceof ArrayBuffer) && !ArrayBuffer.isView(v)) {
      const o = v as Record<string, unknown>;
      v = o.data ?? o.body ?? o.value ?? o.payload ?? Object.values(o)[0];
    }
    if (typeof v === 'string') return Uint8Array.from(Buffer.from(v, 'base64'));
    if (v instanceof ArrayBuffer) return new Uint8Array(v);
    if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    if (Array.isArray(v)) return Uint8Array.from(v as number[]);
    return null;
  }

  private onAudio(ev: unknown) {
    if (this.mode !== 'streaming') return;
    let pcm: Uint8Array | null = null;
    try {
      pcm = this.decodeAudio(ev);
    } catch {
      pcm = null;
    }
    if (!pcm || pcm.length === 0) return;
    this.ctl.voicePayload(this.sessionId, pcm);

    // RMS cho hiệu ứng sóng âm
    let sum = 0;
    const n = pcm.length >> 1;
    for (let i = 0; i < n; i++) {
      const s = (pcm[2 * i] | (pcm[2 * i + 1] << 8)) << 16 >> 16;
      sum += s * s;
    }
    const rms = n ? Math.sqrt(sum / n) / 32768 : 0;
    this.hooks.onLevel(Math.min(1, rms * 6));
  }

  // ─────────────── Dự phòng: Speech-to-Text trên iPhone ───────────────

  private async beginFallback() {
    if (this.mode !== 'waiting') return;
    this.unsubVoice?.();
    this.unsubVoice = undefined;
    this.setMode('fallback');

    Voice.onSpeechPartialResults = (e) => {
      const t = e.value?.[0] ?? '';
      this.lastText = t;
      this.hooks.onTranscript(t, false);
    };
    Voice.onSpeechResults = (e) => {
      const t = e.value?.[0] ?? this.lastText;
      this.lastText = t;
      this.hooks.onTranscript(t, true);
      this.finishFallback();
    };
    Voice.onSpeechVolumeChanged = (e) => {
      const v = typeof e.value === 'number' ? e.value : 0;
      this.hooks.onLevel(Math.max(0, Math.min(1, (v + 2) / 12)));
    };
    Voice.onSpeechError = (e) => {
      if (this.mode === 'fallback') {
        this.hooks.onError(e.error?.message ?? 'Không nhận diện được giọng nói');
        this.cleanupFallback();
      }
    };
    try {
      await Voice.start(LOCALE);
    } catch (e) {
      this.hooks.onError('Không khởi động được nhận diện giọng nói: ' + String(e));
      this.cleanupFallback();
    }
  }

  private finishFallback() {
    if (this.mode !== 'fallback' || this.sentFallback) return;
    this.sentFallback = true;
    const text = this.lastText.trim();
    if (text) void this.pushTextWhenReady(text);
    this.cleanupFallback();
  }

  /** Chờ ô tìm kiếm của máy chiếu xuất hiện rồi điền chữ + Enter. */
  private async pushTextWhenReady(text: string) {
    for (let i = 0; i < 10; i++) {
      if (this.ctl.getIme()) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (this.ctl.sendText(text)) {
      await new Promise((r) => setTimeout(r, 150));
      this.ctl.sendEnter();
    } else {
      this.hooks.onError('Máy chiếu chưa mở ô tìm kiếm — hãy mở ô tìm kiếm rồi thử lại');
    }
  }

  private cleanupFallback() {
    Voice.destroy().catch(() => undefined);
    this.setMode('idle');
    this.hooks.onLevel(0);
  }

  // ─────────────── Tiện ích ───────────────

  private setMode(m: VoiceMode) {
    this.mode = m;
    this.hooks.onMode(m);
  }

  private async ensureMicPermission(): Promise<boolean> {
    if (Platform.OS !== 'android') return true; // iOS tự hỏi khi bắt đầu thu âm
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    return res === PermissionsAndroid.RESULTS.GRANTED;
  }

  dispose() {
    clearTimeout(this.waitTimer);
    this.unsubVoice?.();
    Voice.destroy().catch(() => undefined);
  }
}
