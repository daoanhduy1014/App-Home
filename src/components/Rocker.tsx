import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme/theme';
import { RemoteButton } from './RemoteButton';

interface Props {
  label: 'VOL' | 'CH';
  onPlus(): void;
  onMinus(): void;
  repeat?: boolean;
  height: number;
}

/** Thanh dọc bo tròn: + ở trên, nhãn ở giữa, − ở dưới. */
export function Rocker({ label, onPlus, onMinus, repeat, height }: Props) {
  return (
    <View style={[styles.bar, { height }]}>
      <RemoteButton
        repeat={repeat}
        onPress={onPlus}
        accessibilityLabel={`${label} tăng`}
        style={styles.half}
      >
        <Text style={styles.sign}>+</Text>
      </RemoteButton>
      <Text style={styles.label}>{label}</Text>
      <RemoteButton
        repeat={repeat}
        onPress={onMinus}
        accessibilityLabel={`${label} giảm`}
        style={styles.half}
      >
        <Text style={styles.sign}>–</Text>
      </RemoteButton>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    backgroundColor: colors.key,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  half: { width: '100%', flex: 1, backgroundColor: 'transparent', height: undefined },
  sign: { color: colors.text, fontSize: 30, fontWeight: '400' },
  label: { color: colors.text, fontSize: 24, fontWeight: '600' },
});
