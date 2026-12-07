import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../theme/theme';
import { tap } from './RemoteButton';

interface Props {
  size: number;
  onUp(): void;
  onDown(): void;
  onLeft(): void;
  onRight(): void;
  onOk(): void;
}

export function DPad({ size, onUp, onDown, onLeft, onRight, onOk }: Props) {
  const ok = size * 0.46;
  const arrow = (
    name: 'caret-up' | 'caret-down' | 'caret-back' | 'caret-forward',
    handler: () => void,
    pos: object,
    label: string
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPressIn={() => {
        tap();
        handler();
      }}
      style={({ pressed }) => [styles.arrow, pos, pressed && { opacity: 0.45 }]}
    >
      <Ionicons name={name} size={34} color="#A0A0A5" />
    </Pressable>
  );

  return (
    <View style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }]}>
      {arrow('caret-up', onUp, { top: 6, alignSelf: 'center' }, 'Lên')}
      {arrow('caret-down', onDown, { bottom: 6, alignSelf: 'center' }, 'Xuống')}
      {arrow('caret-back', onLeft, { left: 6, top: size / 2 - 28 }, 'Trái')}
      {arrow('caret-forward', onRight, { right: 6, top: size / 2 - 28 }, 'Phải')}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="OK"
        onPress={() => {
          tap();
          onOk();
        }}
        style={({ pressed }) => [
          styles.ok,
          { width: ok, height: ok, borderRadius: ok / 2 },
          pressed && { backgroundColor: colors.greenDark, transform: [{ scale: 0.96 }] },
        ]}
      >
        <Text style={styles.okText}>OK</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: colors.green,
    backgroundColor: colors.bg,
  },
  arrow: { position: 'absolute', width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  ok: { backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  okText: { color: '#fff', fontSize: 44, fontWeight: '800' },
});
