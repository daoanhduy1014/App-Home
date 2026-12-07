import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextStyle, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';

import { colors, radius } from '../theme/theme';

export const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

interface Props {
  label?: string;
  children?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Nhấn giữ để lặp lại liên tục (VOL, CH...). */
  repeat?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}

export function RemoteButton({
  label,
  children,
  onPress,
  onLongPress,
  repeat,
  style,
  textStyle,
  accessibilityLabel,
}: Props) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const interval = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (interval.current) clearInterval(interval.current);
    timer.current = undefined;
    interval.current = undefined;
  }, []);
  useEffect(() => clear, [clear]);

  if (repeat) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        onPressIn={() => {
          tap();
          onPress?.();
          clear();
          timer.current = setTimeout(() => {
            interval.current = setInterval(() => {
              tap();
              onPress?.();
            }, 120);
          }, 380);
        }}
        onPressOut={clear}
        style={({ pressed }) => [styles.pill, pressed && styles.pressed, style]}
      >
        {children ?? <Text style={[styles.label, textStyle]}>{label}</Text>}
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => {
        tap();
        onPress?.();
      }}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed, style]}
    >
      {children ?? <Text style={[styles.label, textStyle]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    backgroundColor: colors.key,
    borderRadius: radius.pill,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.keyPressed, transform: [{ scale: 0.97 }] },
  label: { color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: 0.3 },
});
