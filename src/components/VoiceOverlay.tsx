import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { VoiceMode } from '../services/VoiceInputService';
import { colors } from '../theme/theme';

interface Props {
  visible: boolean;
  mode: VoiceMode;
  level: number;
  transcript: string;
  error: string | null;
  onDone(): void;
}

const BARS = 21;

export function VoiceOverlay({ visible, mode, level, transcript, error, onDone }: Props) {
  const bars = useRef(Array.from({ length: BARS }, () => new Animated.Value(0.15))).current;
  const idle = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(idle, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true })
    );
    if (visible) loop.start();
    return () => loop.stop();
  }, [visible, idle]);

  useEffect(() => {
    bars.forEach((b, i) => {
      const shape = 1 - Math.abs(i - (BARS - 1) / 2) / ((BARS - 1) / 2); // cao ở giữa
      const jitter = 0.6 + Math.random() * 0.4;
      const target = mode === 'waiting' ? 0.12 + shape * 0.1 : 0.12 + Math.min(1, level) * shape * jitter * 0.9;
      Animated.timing(b, { toValue: target, duration: 90, useNativeDriver: true }).start();
    });
  }, [level, mode, bars]);

  const title =
    mode === 'waiting'
      ? 'Đang gọi trợ lý giọng nói trên máy chiếu…'
      : mode === 'streaming'
        ? 'Đang nghe — nói để tìm kiếm'
        : mode === 'fallback'
          ? 'Đang nghe (nhận diện trên iPhone)'
          : 'Đã xong';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDone}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Ionicons name="mic" size={34} color={colors.green} />
          <Text style={styles.title}>{title}</Text>
          <View style={styles.waveRow}>
            {bars.map((b, i) => (
              <Animated.View key={i} style={[styles.bar, { transform: [{ scaleY: b }] }]} />
            ))}
          </View>
          {!!transcript && <Text style={styles.transcript}>“{transcript}”</Text>}
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Pressable style={styles.done} onPress={onDone} accessibilityRole="button">
            <Text style={styles.doneText}>{mode === 'idle' ? 'Đóng' : 'Xong'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: colors.sheet, borderRadius: 28, padding: 24, alignItems: 'center', gap: 16 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  waveRow: { flexDirection: 'row', alignItems: 'center', height: 80, gap: 4 },
  bar: { width: 5, height: 80, borderRadius: 3, backgroundColor: colors.green },
  transcript: { color: colors.text, fontSize: 18, textAlign: 'center' },
  error: { color: colors.yellow, fontSize: 13, textAlign: 'center' },
  done: { backgroundColor: colors.green, paddingHorizontal: 36, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  doneText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
