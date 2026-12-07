import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { KeyCode, numKey } from '../protocol/keycodes';
import type { RemoteController } from '../services/RemoteProtocolService';
import { colors } from '../theme/theme';
import { RemoteButton } from './RemoteButton';

interface Props {
  visible: boolean;
  controller: RemoteController;
  onClose(): void;
}

export function NumpadModal({ visible, controller, onClose }: Props) {
  const digit = (d: number) => (
    <RemoteButton key={d} label={String(d)} style={styles.key} textStyle={styles.keyText} onPress={() => controller.sendKey(numKey(d))} />
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.header}>
          <Text style={styles.title}>Bàn phím số</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Đóng">
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.grid}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit)}
          <RemoteButton style={styles.key} onPress={() => controller.sendKey(KeyCode.DEL)} accessibilityLabel="Xoá">
            <Ionicons name="backspace-outline" size={26} color="#fff" />
          </RemoteButton>
          {digit(0)}
          <RemoteButton label="OK" style={[styles.key, { backgroundColor: colors.green }]} textStyle={styles.keyText} onPress={() => controller.sendKey(KeyCode.DPAD_CENTER)} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: colors.sheet, padding: 18, paddingBottom: 34, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  key: { width: '30%', height: 64 },
  keyText: { fontSize: 26 },
});
