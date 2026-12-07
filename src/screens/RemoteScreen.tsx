import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

import { DPad } from '../components/DPad';
import { KeyboardInputModal } from '../components/KeyboardInputModal';
import { NumpadModal } from '../components/NumpadModal';
import { RemoteButton, tap } from '../components/RemoteButton';
import { Rocker } from '../components/Rocker';
import { VoiceOverlay } from '../components/VoiceOverlay';
import { KeyCode } from '../protocol/keycodes';
import { KEYMAP } from '../protocol/keymap';
import { ConnectionState, DemoSession, RemoteController } from '../services/RemoteProtocolService';
import { VoiceInputService, VoiceMode } from '../services/VoiceInputService';
import { colors } from '../theme/theme';

interface Props {
  controller: RemoteController;
  deviceName: string;
  onSwitchDevice(): void;
  onOpenSettings(): void;
}

export function RemoteScreen({ controller, deviceName, onSwitchDevice, onOpenSettings }: Props) {
  const { width } = useWindowDimensions();
  const [conn, setConn] = useState<ConnectionState>(controller.state);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [showNumpad, setShowNumpad] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('idle');
  const [level, setLevel] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [demoLog, setDemoLog] = useState('Chạm bất kỳ phím nào để thử');
  const heldVoice = useRef(false);

  useEffect(() => controller.onState((s) => setConn(s)), [controller]);
  useEffect(() => {
    if (controller instanceof DemoSession) return controller.onLog(setDemoLog);
  }, [controller]);

  const voice = useMemo(
    () =>
      new VoiceInputService(controller, {
        onMode: (m) => {
          setVoiceMode(m);
          if (m === 'idle') setTimeout(() => setVoiceOpen(false), 700);
        },
        onLevel: setLevel,
        onTranscript: (t) => setTranscript(t),
        onError: setVoiceError,
      }),
    [controller]
  );
  useEffect(() => () => voice.dispose(), [voice]);

  const startVoice = () => {
    setTranscript('');
    setVoiceError(null);
    setVoiceOpen(true);
    void voice.start();
  };

  const key = (code: number) => () => controller.sendKey(code);

  const dpadSize = Math.min(width * 0.6, 290);
  const dot =
    conn === 'connected' ? colors.green : conn === 'error' || conn === 'disconnected' ? colors.red : colors.yellow;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Hàng 1: nguồn + tên máy chiếu */}
      <View style={styles.row1}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Nguồn"
          onPress={() => {
            tap();
            controller.sendKey(KEYMAP.power);
          }}
          style={({ pressed }) => [styles.powerWrap, pressed && { opacity: 0.7 }]}
        >
          <LinearGradient
            colors={[colors.green, '#34D399', colors.yellow]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.powerBorder}
          >
            <View style={styles.powerInner}>
              <Ionicons name="power" size={26} color="#fff" />
            </View>
          </LinearGradient>
        </Pressable>

        <Pressable onPress={onSwitchDevice} style={styles.badge} accessibilityRole="button" accessibilityLabel="Đổi máy chiếu">
          <Text style={styles.badgeText} numberOfLines={1}>
            {controller.isDemo ? 'Demo' : deviceName}
          </Text>
          <View style={[styles.statusDot, { backgroundColor: dot }]} />
        </Pressable>
      </View>

      {controller.isDemo && (
        <Text style={styles.demoLog} numberOfLines={1}>
          DEMO · {demoLog}
        </Text>
      )}
      {!controller.isDemo && conn !== 'connected' && (
        <Text style={styles.demoLog}>
          {conn === 'reconnecting' ? 'Mất kết nối — đang thử lại…' : 'Đang kết nối…'}
        </Text>
      )}

      {/* Hàng 2 */}
      <View style={styles.row}>
        <RemoteButton label="TV" style={styles.cell} onPress={key(KEYMAP.tv)} />
        <RemoteButton style={styles.cell} onPress={key(KEYMAP.home)} accessibilityLabel="Home">
          <Ionicons name="home" size={26} color="#fff" />
        </RemoteButton>
        <RemoteButton style={styles.cell} onPress={key(KEYMAP.source)} accessibilityLabel="Nguồn vào">
          <MaterialCommunityIcons name="login-variant" size={28} color="#fff" />
        </RemoteButton>
      </View>

      {/* Hàng 3 */}
      <View style={styles.row}>
        <RemoteButton label="INPUT" style={styles.cell} onPress={key(KEYMAP.input)} />
        <View style={styles.cell} />
        <RemoteButton label="APPS" style={styles.cell} onPress={key(KEYMAP.apps)} />
      </View>

      {/* Điều hướng */}
      <DPad
        size={dpadSize}
        onUp={key(KeyCode.DPAD_UP)}
        onDown={key(KeyCode.DPAD_DOWN)}
        onLeft={key(KeyCode.DPAD_LEFT)}
        onRight={key(KeyCode.DPAD_RIGHT)}
        onOk={key(KeyCode.DPAD_CENTER)}
      />

      {/* Hàng 5 */}
      <View style={styles.row}>
        <RemoteButton style={styles.cell} onPress={key(KEYMAP.back)} accessibilityLabel="Quay lại">
          <Ionicons name="arrow-back" size={28} color="#fff" />
        </RemoteButton>
        <View style={styles.cell} />
        <RemoteButton label="EXIT" style={styles.cell} onPress={key(KEYMAP.exit)} />
      </View>

      {/* Cụm 6: VOL | SLEEP-MUTE-MENU | CH */}
      <View style={styles.cluster}>
        <View style={styles.col}>
          <Rocker label="VOL" repeat height={190} onPlus={key(KEYMAP.volUp)} onMinus={key(KEYMAP.volDown)} />
        </View>
        <View style={[styles.col, { justifyContent: 'space-between', height: 190 }]}>
          <RemoteButton label="SLEEP" style={styles.midBtn} onPress={key(KEYMAP.sleep)} />
          <RemoteButton style={styles.midBtn} onPress={key(KEYMAP.mute)} accessibilityLabel="Tắt tiếng">
            <Ionicons name="volume-mute" size={26} color="#fff" />
          </RemoteButton>
          <RemoteButton label="MENU" style={styles.midBtn} onPress={key(KEYMAP.menu)} />
        </View>
        <View style={styles.col}>
          <Rocker label="CH" height={190} onPlus={key(KEYMAP.chUp)} onMinus={key(KEYMAP.chDown)} />
        </View>
      </View>

      {/* Thanh dưới: Micro | QWERTY | Số | Cài đặt */}
      <View style={styles.bottom}>
        <Pressable
          style={styles.bottomItem}
          accessibilityLabel="Tìm kiếm giọng nói"
          onPress={() => {
            tap();
            if (heldVoice.current) {
              heldVoice.current = false;
              return;
            }
            voice.active ? void voice.stop() : startVoice();
          }}
          onLongPress={() => {
            tap();
            heldVoice.current = true;
            startVoice();
          }}
          onPressOut={() => {
            if (heldVoice.current) {
              void voice.stop();
              setTimeout(() => (heldVoice.current = false), 50);
            }
          }}
        >
          <Ionicons name="mic" size={30} color="#fff" />
          <View style={[styles.tabDot, { backgroundColor: conn === 'connected' ? colors.green : colors.textDim }]} />
        </Pressable>
        <Pressable
          style={styles.bottomItem}
          accessibilityLabel="Bàn phím chữ"
          onPress={() => {
            tap();
            setShowKeyboard(true);
          }}
        >
          <MaterialCommunityIcons name="keyboard-outline" size={32} color="#fff" />
        </Pressable>
        <Pressable
          style={styles.bottomItem}
          accessibilityLabel="Bàn phím số"
          onPress={() => {
            tap();
            setShowNumpad(true);
          }}
        >
          <MaterialCommunityIcons name="dialpad" size={30} color="#fff" />
        </Pressable>
        <Pressable
          style={styles.bottomItem}
          accessibilityLabel="Cài đặt"
          onPress={() => {
            tap();
            onOpenSettings();
          }}
        >
          <Ionicons name="settings-sharp" size={28} color={colors.textDim} />
        </Pressable>
      </View>

      <KeyboardInputModal visible={showKeyboard} controller={controller} onClose={() => setShowKeyboard(false)} />
      <NumpadModal visible={showNumpad} controller={controller} onClose={() => setShowNumpad(false)} />
      <VoiceOverlay
        visible={voiceOpen}
        mode={voiceMode}
        level={level}
        transcript={transcript}
        error={voiceError}
        onDone={() => {
          void voice.stop();
          setVoiceOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 18, justifyContent: 'space-between', paddingTop: 4 },
  row1: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  powerWrap: { width: 78 },
  powerBorder: { borderRadius: 30, padding: 3 },
  powerInner: { height: 50, borderRadius: 27, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.key, paddingHorizontal: 14, height: 38, borderRadius: 19, maxWidth: '58%' },
  badgeText: { color: colors.text, fontWeight: '700', fontSize: 15, flexShrink: 1 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  demoLog: { color: colors.yellow, fontSize: 12, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 14 },
  cell: { flex: 1, height: 52 },
  cluster: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  col: { flex: 1 },
  midBtn: { width: '100%', height: 54 },
  bottom: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', paddingTop: 2 },
  bottomItem: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 54, gap: 4 },
  tabDot: { width: 7, height: 7, borderRadius: 4 },
});
