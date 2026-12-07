import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';

import type { RemoteController } from '../services/RemoteProtocolService';
import { colors } from '../theme/theme';
import { tap } from './RemoteButton';
import { KeyCode } from '../protocol/keycodes';

interface Props {
  visible: boolean;
  controller: RemoteController;
  onClose(): void;
}

type Mode = 'live' | 'paste';

/** Bỏ dấu tiếng Việt (máy chiếu / YouTube TV bỏ qua ký tự có dấu). */
const stripVi = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

/**
 * Nhập chữ từ bàn phím iPhone sang ô tìm kiếm của máy chiếu.
 *  - Gõ trực tiếp: mỗi lần đổi nội dung → RemoteImeBatchEdit (đồng bộ toàn bộ ô nhập).
 *  - Dán & Gửi: soạn / dán một đoạn dài rồi bắn một lần.
 */
export function KeyboardInputModal({ visible, controller, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('live');
  const [text, setText] = useState('');
  const [pressEnter, setPressEnter] = useState(false);
  const [stripMarks, setStripMarks] = useState(true);
  const [hint, setHint] = useState<string | null>(null);
  const [tvFieldOpen, setTvFieldOpen] = useState(!!controller.getIme());
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  /** Nội dung mà máy chiếu đang có (theo những gì ta đã gửi) — để chỉ gửi phần thay đổi. */
  const sentRef = useRef('');

  useEffect(() => {
    if (!visible) return;
    const ime = controller.getIme();
    setText(ime?.value ?? '');
    sentRef.current = ime?.value ?? '';
    setTvFieldOpen(!!ime);
    setHint(null);
    return controller.onIme((s) => setTvFieldOpen(!!s));
  }, [visible, controller]);

  const sync = (t: string) => {
    setText(t);
    if (mode !== 'live') return;
    // Máy chiếu thay vùng chữ [start,end) bằng `value`: chỉ gửi phần khác biệt so với
    // những gì ô nhập đang có (thêm / xoá / bộ gõ tiếng Việt sửa dấu đều xử lý được).
    const prev = sentRef.current;
    const out = stripMarks ? stripVi(t) : t;
    if (out === prev) return;
    let k = 0;
    while (k < prev.length && k < out.length && prev[k] === out[k]) k++;
    const ok = controller.editRange(out.slice(k), k, prev.length);
    sentRef.current = out;
    setHint(ok ? null : 'Hãy mở ô tìm kiếm / ô nhập chữ trên máy chiếu trước');
  };

  const send = () => {
    if (!text) return;
    // Thay toàn bộ nội dung ô nhập bằng đoạn đã soạn
    const out = stripMarks ? stripVi(text) : text;
    const ok = controller.editRange(out, 0, sentRef.current.length);
    if (!ok) return setHint('Hãy mở ô tìm kiếm / ô nhập chữ trên máy chiếu trước');
    sentRef.current = out;
    setHint(null);
    if (pressEnter) setTimeout(() => controller.sendEnter(), 150);
  };

  /**
   * Xác nhận = bấm phím "TÌM KIẾM" trên bàn phím ảo của YouTube TV.
   * Bố cục: 4 hàng chữ, hàng cuối gồm [DẤU CÁCH][XÓA][TÌM KIẾM]. Vùng chọn mặc định
   * nằm ở phím "V" (hàng 4, cột đầu): ▼ → DẤU CÁCH, ▶ → XÓA, ▶ → TÌM KIẾM, rồi OK.
   */
  const confirmSelection = () => {
    tap();
    const seq = [KeyCode.DPAD_DOWN, KeyCode.DPAD_RIGHT, KeyCode.DPAD_RIGHT, KeyCode.DPAD_CENTER];
    seq.forEach((code, i) => setTimeout(() => controller.sendKey(code), i * 150));
  };

  /** Xoá toàn bộ chữ trong ô nhập trên máy chiếu (kể cả chữ có sẵn, không do app gõ). */
  const clearAll = () => {
    tap();
    // Vùng thay thế lớn hơn độ dài thực → máy chiếu tự cắt về cuối ô.
    controller.editRange('', 0, Math.max(500, sentRef.current.length));
    sentRef.current = '';
    setText('');
    setHint(null);
  };

  const paste = async () => {
    tap();
    const clip = await Clipboard.getStringAsync();
    if (clip) setText((prev) => prev + clip);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Nhập chữ lên máy chiếu</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Đóng">
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.segment}>
            {(['live', 'paste'] as Mode[]).map((m) => (
              <Pressable
                key={m}
                onPress={() => {
                  tap();
                  setMode(m);
                  setHint(null);
                  setTimeout(() => input.current?.focus(), 50);
                }}
                style={[styles.segBtn, mode === m && styles.segActive]}
              >
                <Text style={[styles.segText, mode === m && { color: '#fff' }]}>
                  {m === 'live' ? 'Gõ trực tiếp' : 'Dán & Gửi'}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.status}>
            <View style={[styles.dot, { backgroundColor: tvFieldOpen ? colors.green : colors.textDim }]} />
            <Text style={styles.statusText}>
              {tvFieldOpen ? 'Máy chiếu đang chờ nhập chữ' : 'Chưa thấy ô nhập trên máy chiếu'}
            </Text>
          </View>

          <TextInput
            ref={input}
            autoFocus
            value={text}
            onChangeText={sync}
            onSubmitEditing={() => {
              if (mode === 'live') confirmSelection();
              else send();
            }}
            returnKeyType="go"
            enablesReturnKeyAutomatically={false}
            blurOnSubmit={false}
            multiline={mode === 'paste'}
            autoCorrect={false}
            autoCapitalize="none"
            placeholder={mode === 'live' ? 'Gõ để chữ hiện ngay trên máy chiếu…' : 'Dán hoặc gõ nội dung dài…'}
            placeholderTextColor={colors.textDim}
            style={[styles.input, mode === 'paste' && { minHeight: 96, textAlignVertical: 'top' }]}
          />

          {mode === 'live' && (
            <View style={styles.navRow}>
              {([
                ['chevron-back', KeyCode.DPAD_LEFT],
                ['chevron-up', KeyCode.DPAD_UP],
                ['chevron-down', KeyCode.DPAD_DOWN],
                ['chevron-forward', KeyCode.DPAD_RIGHT],
              ] as const).map(([icon, code]) => (
                <Pressable
                  key={icon}
                  style={styles.navBtn}
                  onPress={() => {
                    tap();
                    controller.sendKey(code);
                  }}
                >
                  <Ionicons name={icon} size={22} color="#fff" />
                </Pressable>
              ))}
              <Pressable
                style={[styles.navBtn, styles.navOk]}
                onPress={() => {
                  tap();
                  controller.sendKey(KeyCode.DPAD_CENTER);
                }}
              >
                <Text style={styles.navOkText}>OK</Text>
              </Pressable>
            </View>
          )}

          <Pressable style={styles.clearBtn} onPress={clearAll}>
            <Ionicons name="trash-outline" size={16} color={colors.textDim} />
            <Text style={styles.clearText}>Xoá hết chữ trên máy chiếu</Text>
          </Pressable>

          {hint && <Text style={styles.hint}>{hint}</Text>}

          <View style={styles.row}>
            <Text style={styles.statusText}>Bỏ dấu khi gửi (máy chiếu không nhận chữ có dấu)</Text>
            <Switch
              value={stripMarks}
              onValueChange={setStripMarks}
              trackColor={{ true: colors.green, false: colors.key }}
            />
          </View>

          {mode === 'paste' && (
            <>
              <View style={styles.row}>
                <Text style={styles.statusText}>Bấm Enter / Tìm kiếm sau khi gửi</Text>
                <Switch
                  value={pressEnter}
                  onValueChange={setPressEnter}
                  trackColor={{ true: colors.green, false: colors.key }}
                />
              </View>
              <View style={styles.row}>
                <Pressable style={[styles.btn, styles.btnGhost]} onPress={paste}>
                  <Ionicons name="clipboard-outline" size={18} color="#fff" />
                  <Text style={styles.btnText}>Dán từ bộ nhớ tạm</Text>
                </Pressable>
                <Pressable
                  style={[styles.btn, { backgroundColor: colors.green }]}
                  onPress={() => {
                    tap();
                    send();
                  }}
                >
                  <Ionicons name="send" size={18} color="#fff" />
                  <Text style={styles.btnText}>Gửi</Text>
                </Pressable>
              </View>
            </>
          )}

        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  clearBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 2 },
  clearText: { color: colors.textDim, fontSize: 13 },
  navRow: { flexDirection: 'row', gap: 8 },
  navBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.key,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navOk: { backgroundColor: colors.green, flex: 1.4 },
  navOkText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: colors.sheet,
    padding: 18,
    paddingBottom: 26,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 12,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  segment: { flexDirection: 'row', backgroundColor: colors.key, borderRadius: 14, padding: 3 },
  segBtn: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 11 },
  segActive: { backgroundColor: colors.greenDark },
  segText: { color: colors.textDim, fontWeight: '600' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: colors.textDim, fontSize: 13, flexShrink: 1 },
  input: {
    backgroundColor: colors.key,
    color: colors.text,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
  },
  hint: { color: colors.yellow, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  btn: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhost: { backgroundColor: colors.key },
  btnText: { color: '#fff', fontWeight: '700' },
});
