import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConnectScreen } from './src/screens/ConnectScreen';
import { RemoteScreen } from './src/screens/RemoteScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import {
  SavedDevice,
  getLastDevice,
  loadDevices,
  setLastDevice,
} from './src/services/DeviceStore';
import { DemoSession, RemoteController, RemoteSession } from './src/services/RemoteProtocolService';
import { colors } from './src/theme/theme';
import { describeError } from './src/utils/errors';

type Screen = 'boot' | 'connect' | 'remote';

export default function App() {
  const [screen, setScreen] = useState<Screen>('boot');
  const [controller, setController] = useState<RemoteController | null>(null);
  const [device, setDevice] = useState<SavedDevice | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSwitch, setShowSwitch] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const current = useRef<RemoteController | null>(null);

  const swap = useCallback((next: RemoteController | null) => {
    current.current?.disconnect();
    current.current = next;
    setController(next);
  }, []);

  /** Kết nối tới máy chiếu đã ghép nối — ném lỗi nếu thất bại. */
  const connectTo = useCallback(
    async (d: SavedDevice) => {
      const session = new RemoteSession(d.host);
      await session.connect();
      swap(session);
      setDevice(d);
      await setLastDevice(d.id);
      setNotice(null);
      setShowSwitch(false);
      setShowSettings(false);
      setScreen('remote');
    },
    [swap]
  );

  const startDemo = useCallback(() => {
    swap(new DemoSession());
    setDevice(null);
    setShowSwitch(false);
    setShowSettings(false);
    setScreen('remote');
  }, [swap]);

  // Tự kết nối lại máy chiếu dùng gần nhất.
  useEffect(() => {
    (async () => {
      try {
        const [list, last] = await Promise.all([loadDevices(), getLastDevice()]);
        const target = list.find((d) => d.id === last && d.paired);
        if (target) {
          await connectTo(target);
          return;
        }
      } catch (e) {
        setNotice(`Không tự kết nối được: ${describeError(e)}`);
      }
      setScreen('connect');
    })();
    return () => current.current?.disconnect();
  }, [connectTo]);

  if (screen === 'boot') {
    return (
      <View style={styles.boot}>
        <StatusBar style="light" />
        <ActivityIndicator color={colors.green} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {screen === 'connect' || !controller ? (
        <ConnectScreen notice={notice} onConnect={connectTo} onDemo={startDemo} />
      ) : (
        <>
          <RemoteScreen
            controller={controller}
            deviceName={device?.name ?? 'Demo'}
            onSwitchDevice={() => setShowSwitch(true)}
            onOpenSettings={() => setShowSettings(true)}
          />
          <Modal visible={showSwitch} animationType="slide" onRequestClose={() => setShowSwitch(false)}>
            <ConnectScreen onConnect={connectTo} onDemo={startDemo} onClose={() => setShowSwitch(false)} />
          </Modal>
          <Modal visible={showSettings} animationType="slide" onRequestClose={() => setShowSettings(false)}>
            <SettingsScreen
              currentId={device?.id}
              isDemo={controller.isDemo}
              controller={controller}
              onClose={() => setShowSettings(false)}
              onManageDevices={() => {
                setShowSettings(false);
                setShowSwitch(true);
              }}
              onExitDemo={() => {
                swap(null);
                setShowSettings(false);
                setScreen('connect');
              }}
              onUseDevice={(d) => {
                if (d.paired) connectTo(d).catch((e: unknown) => setNotice(describeError(e)));
              }}
            />
          </Modal>
        </>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  boot: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
});
