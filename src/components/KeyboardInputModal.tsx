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

interface Props {
  visible: boolean;
  controller: RemoteController;
  onClose(): void;
}

type Mode = 'live' | 'paste';

/**
 * Nhập chữ từ bàn phím iPhone sang ô tìm kiếm của máy chiếu.
 *  - Gõ trực tiếp: mỗi lần đổi nội dung → RemoteImeBatchEdit (đồng bộ toàn bộ ô nhập).
 *  - Dán & Gửi: soạn / dán một đoạn dài rồi bắn một lần.
 */
export function KeyboardInputModal({ visible, controller, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('live');
  const [text, setText] = useState('');
  const [pressEnter, setPressEnter] = useState(true);
  const [hint, setHint] = useState<string | null>(null);
  const [tvFieldOpen, setTvFieldOpen] = useState(!!controller.getIme());
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  /** Nội dung mà máy chiếu đang có (theo những gì ta đã gửi) — để chỉ gửi phần thay đổi. */
  const sentRef = useRef('');
  const [dbgLines, setDbgLines] = useState<string[]>([]);
  useEffect(() => (visible && controller.onDebug ? controller.onDebug(setDbgLines) : undefined), [visible, controller]);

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
    // Máy chiếu CHÈN văn bản tại con trỏ → chữ mới thêm vào cuối thì gửi phần thêm;
    // mọi thay đổi khác (xoá, bộ gõ tiếng Việt sửa dấu…) thì thay cả nội dung ô.
    // Không dùng phím Backspace vì Google TV hiểu nó là "Quay lại".
    const prev = sentRef.current;
    let ok = true;
    if (t === prev) return;
    if (t.startsWith(prev)) ok = controller.sendText(t.slice(prev.length));
    else ok = controller.replaceText(t);
    sentRef.current = t;
    setHint(ok ? null : 'Hãy mở ô tìm kiếm / ô nhập chữ trên máy chiếu trước');
  };

  const send = () => {
    if (!text) return;
    const ok = controller.sendText(text);
    if (!ok) return setHint('Hãy mở ô tìm kiếm / ô nhập chữ trên máy chiếu trước');
    setHint(null);
    if (pressEnter) setTimeout(() => controller.sendEnter(), 150);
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
              if (mode === 'live') controller.sendEnter();
              else send();
            }}
            returnKeyType="search"
            blurOnSubmit={false}
            multiline={mode === 'paste'}
            autoCorrect={false}
            autoCapitalize="none"
            placeholder={mode === 'live' ? 'Gõ để chữ hiện ngay trên máy chiếu…' : 'Dán hoặc gõ nội dung dài…'}
            placeholderTextColor={colors.textDim}
            style={[styles.input, mode === 'paste' && { minHeight: 96, textAlignVertical: 'top' }]}
          />

          {hint && <Text style={styles.hint}>{hint}</Text>}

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

          {/* THỬ NGHIỆM TẠM — sẽ gỡ sau khi tìm ra cách xoá/sửa chữ */}
          {controller.debugEdit && (
            <View style={styles.dbg}>
              <View style={styles.dbgRow}>
                {[
                  ['1 chèn abc', 'abc', 3, 3, true],
                  ['2 xoá cuối', '', 2, 3, true],
                  ['3 thay XY', 'XY', 0, 3, true],
                  ['4 ins=0 Q', 'Q', 1, 1, false],
                  ['5 rỗng 0..0', '', 0, 0, true],
                  ['6 rỗng ins=0', '', 0, 0, false],
                ].map(([label, t, a, b, ins]) => (
                  <Pressable
                    key={label as string}
                    style={styles.dbgBtn}
                    onPress={() => controller.debugEdit!(t as string, a as number, b as number, ins as boolean)}
                  >
                    <Text style={styles.dbgBtnText}>{label as string}</Text>
                  </Pressable>
                ))}
              </View>
              {dbgLines.map((l, i) => (
                <Text key={i} style={styles.dbgText}>{l}</Text>
              ))}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dbg: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#555', paddingTop: 8, gap: 2 },
  dbgRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  dbgBtn: { backgroundColor: '#333', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  dbgBtnText: { color: '#fff', fontSize: 12 },
  dbgText: { color: '#9aa', fontSize: 11 },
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
