import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PairingSession } from '../services/RemoteProtocolService';
import { describeError } from '../utils/errors';
import { colors } from '../theme/theme';

interface Props {
  visible: boolean;
  host: string;
  defaultName: string;
  onCancel(): void;
  onPaired(name: string): void;
}

type Step = 'starting' | 'pin' | 'verifying' | 'error';

/** Ghép nối lần đầu: máy chiếu hiện mã PIN 6 ký tự → nhập vào đây. */
export function PairingModal({ visible, host, defaultName, onCancel, onPaired }: Props) {
  const [step, setStep] = useState<Step>('starting');
  const [msg, setMsg] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState(defaultName);
  const session = useRef<PairingSession | null>(null);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setStep('starting');
    setMsg('Đang kết nối tới máy chiếu…');
    setPin('');
    setName(defaultName);
    const s = new PairingSession(host);
    session.current = s;
    s.begin(() => !cancelled && setMsg('Đang tạo chứng chỉ bảo mật (chỉ lần đầu, khoảng vài giây)…'))
      .then(() => !cancelled && setStep('pin'))
      .catch((e: unknown) => {
        if (cancelled) return;
        setMsg(describeError(e));
        setStep('error');
      });
    return () => {
      cancelled = true;
      s.close();
    };
  }, [visible, host, defaultName]);

  const submit = async () => {
    setStep('verifying');
    try {
      await session.current!.finish(pin);
      onPaired(name.trim() || defaultName);
    } catch (e) {
      const m = describeError(e);
      setMsg(m);
      setStep(/PIN/.test(m) ? 'pin' : 'error');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Ghép nối máy chiếu</Text>
          <Text style={styles.sub}>{host}</Text>

          {(step === 'starting' || step === 'verifying') && (
            <>
              <ActivityIndicator color={colors.green} size="large" />
              <Text style={styles.msg}>{step === 'verifying' ? 'Đang xác minh mã PIN…' : msg}</Text>
            </>
          )}

          {step === 'pin' && (
            <>
              <Text style={styles.msg}>
                {msg || 'Nhìn lên màn hình máy chiếu, nhập mã PIN 6 ký tự đang hiển thị.'}
              </Text>
              <TextInput
                autoFocus
                value={pin}
                onChangeText={(t) => setPin(t.replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(0, 6))}
                maxLength={6}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="______"
                placeholderTextColor={colors.textDim}
                style={styles.pin}
              />
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Tên gợi nhớ (VD: Phòng khách)"
                placeholderTextColor={colors.textDim}
                style={styles.name}
              />
              <Pressable
                disabled={pin.length !== 6}
                onPress={submit}
                style={[styles.primary, pin.length !== 6 && { opacity: 0.4 }]}
              >
                <Text style={styles.primaryText}>Ghép nối</Text>
              </Pressable>
            </>
          )}

          {step === 'error' && <Text style={[styles.msg, { color: colors.yellow }]}>{msg}</Text>}

          <Pressable onPress={onCancel} style={styles.cancel}>
            <Text style={styles.cancelText}>{step === 'error' ? 'Đóng' : 'Huỷ'}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 22 },
  card: { backgroundColor: colors.sheet, borderRadius: 26, padding: 22, gap: 14, alignItems: 'stretch' },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  sub: { color: colors.textDim, textAlign: 'center' },
  msg: { color: colors.text, textAlign: 'center', lineHeight: 20 },
  pin: {
    backgroundColor: colors.key,
    color: colors.text,
    fontSize: 34,
    letterSpacing: 10,
    textAlign: 'center',
    borderRadius: 16,
    paddingVertical: 12,
    fontWeight: '700',
  },
  name: { backgroundColor: colors.key, color: colors.text, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  primary: { backgroundColor: colors.green, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: '800', fontSize: 17 },
  cancel: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { color: colors.textDim, fontSize: 15 },
});
