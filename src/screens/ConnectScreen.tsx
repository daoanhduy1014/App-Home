import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PairingModal } from '../components/PairingModal';
import { tap } from '../components/RemoteButton';
import { SavedDevice, loadDevices, removeDevice, upsertDevice } from '../services/DeviceStore';
import { DiscoveredDevice, DiscoveryService, REMOTE_PORT } from '../services/RemoteProtocolService';
import { colors } from '../theme/theme';
import { describeError } from '../utils/errors';

interface Props {
  notice?: string | null;
  /** Kết nối tới thiết bị đã ghép nối. */
  onConnect(device: SavedDevice): Promise<void>;
  onDemo(): void;
  onClose?(): void;
}

type Row =
  | { type: 'h'; key: string; title: string }
  | { type: 's'; key: string; d: SavedDevice }
  | { type: 'f'; key: string; d: DiscoveredDevice };

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

export function ConnectScreen({ notice, onConnect, onDemo, onClose }: Props) {
  const [saved, setSaved] = useState<SavedDevice[]>([]);
  const [found, setFound] = useState<DiscoveredDevice[]>([]);
  const [scanning, setScanning] = useState(true);
  const [manual, setManual] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(notice ?? null);
  const [pairing, setPairing] = useState<{ host: string; name: string; model?: string } | null>(null);
  const [failed, setFailed] = useState<SavedDevice | null>(null);
  const discovery = useRef(new DiscoveryService()).current;

  const refresh = useCallback(() => loadDevices().then(setSaved), []);

  const startScan = useCallback(() => {
    setScanning(true);
    discovery.stop();
    discovery.start(setFound);
    setTimeout(() => setScanning(false), 8000);
  }, [discovery]);

  useEffect(() => {
    refresh();
    startScan();
    return () => discovery.stop();
  }, [refresh, startScan, discovery]);

  const connectSaved = async (d: SavedDevice) => {
    tap();
    setBusyId(d.id);
    setError(null);
    setFailed(null);
    try {
      await onConnect(d);
    } catch (e) {
      setError(describeError(e));
      setFailed(d);
    } finally {
      setBusyId(null);
    }
  };

  const choose = (host: string, name: string, model?: string) => {
    tap();
    const existing = saved.find((s) => s.host === host && s.paired);
    if (existing) return void connectSaved(existing);
    setPairing({ host, name, model });
  };

  const addManual = () => {
    const ip = manual.trim();
    if (!IPV4.test(ip)) return setError('Địa chỉ IP không hợp lệ (ví dụ 192.168.1.50)');
    setError(null);
    choose(ip, `Máy chiếu ${ip}`);
  };

  const onPaired = async (friendly: string) => {
    if (!pairing) return;
    const device: SavedDevice = {
      id: `${pairing.host}:${REMOTE_PORT}`,
      name: friendly,
      model: pairing.model,
      host: pairing.host,
      paired: true,
    };
    await upsertDevice(device);
    setPairing(null);
    await refresh();
    await connectSaved(device);
  };

  const confirmRemove = (d: SavedDevice) =>
    Alert.alert('Xoá máy chiếu', `Quên "${d.name}"? Bạn sẽ cần ghép nối lại bằng mã PIN.`, [
      { text: 'Huỷ', style: 'cancel' },
      { text: 'Xoá', style: 'destructive', onPress: () => removeDevice(d.id).then(setSaved) },
    ]);

  const unsavedFound = found.filter((f) => !saved.some((s) => s.host === f.host));
  const rows: Row[] = [
    { type: 'h', key: 'h-saved', title: 'Đã ghép nối' },
    ...saved.map((d): Row => ({ type: 's', key: d.id, d })),
    { type: 'h', key: 'h-found', title: 'Tìm thấy trong mạng Wi-Fi' },
    ...unsavedFound.map((d): Row => ({ type: 'f', key: d.id, d })),
  ];

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={styles.header}>
          <Text style={styles.h1}>Chọn máy chiếu</Text>
          {onClose && (
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Đóng">
              <Ionicons name="close" size={28} color={colors.text} />
            </Pressable>
          )}
        </View>

        {!!error && (
          <View style={styles.error}>
            <Ionicons name="alert-circle" size={18} color={colors.yellow} />
            <Text style={styles.errorText}>{error}</Text>
            {failed && (
              <Pressable
                onPress={() => {
                  setError(null);
                  setPairing({ host: failed.host, name: failed.name, model: failed.model });
                  setFailed(null);
                }}
                hitSlop={8}
              >
                <Text style={styles.repair}>Ghép nối lại</Text>
              </Pressable>
            )}
          </View>
        )}

        <FlatList<Row>
          data={rows}
          keyExtractor={(i) => i.key}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          renderItem={({ item }) => {
            if (item.type === 'h') {
              return (
                <View style={styles.sectionRow}>
                  <Text style={styles.section}>{item.title}</Text>
                  {item.key === 'h-found' &&
                    (scanning ? (
                      <ActivityIndicator color={colors.green} size="small" />
                    ) : (
                      <Pressable onPress={startScan} hitSlop={10}>
                        <Ionicons name="refresh" size={20} color={colors.green} />
                      </Pressable>
                    ))}
                </View>
              );
            }
            if (item.type === 's') {
              const d = item.d;
              return (
                <Pressable
                  style={styles.item}
                  onPress={() => connectSaved(d)}
                  onLongPress={() => confirmRemove(d)}
                >
                  <Ionicons name="videocam" size={24} color={colors.green} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{d.name}</Text>
                    <Text style={styles.itemSub}>{d.model ? `${d.model} · ` : ''}{d.host}</Text>
                  </View>
                  {busyId === d.id ? (
                    <ActivityIndicator color={colors.green} />
                  ) : (
                    <Pressable onPress={() => confirmRemove(d)} hitSlop={10}>
                      <Ionicons name="trash-outline" size={20} color={colors.textDim} />
                    </Pressable>
                  )}
                </Pressable>
              );
            }
            const d = item.d;
            return (
              <Pressable style={styles.item} onPress={() => choose(d.host, d.name, d.name)}>
                <Ionicons name="wifi" size={22} color={colors.textDim} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{d.name}</Text>
                  <Text style={styles.itemSub}>{d.host}</Text>
                </View>
                <Text style={styles.pairHint}>Ghép nối</Text>
              </Pressable>
            );
          }}
          ListFooterComponent={
            <View style={{ gap: 12, marginTop: 8 }}>
              {saved.length === 0 && unsavedFound.length === 0 && !scanning && (
                <Text style={styles.empty}>
                  Chưa thấy máy chiếu nào. Hãy bật máy chiếu, nối cùng Wi-Fi với iPhone, cho phép “Mạng cục bộ”
                  trong Cài đặt iOS, hoặc nhập IP bên dưới.
                </Text>
              )}
              <Text style={styles.section}>Nhập IP thủ công</Text>
              <View style={styles.manualRow}>
                <TextInput
                  value={manual}
                  onChangeText={setManual}
                  placeholder="192.168.1.50"
                  placeholderTextColor={colors.textDim}
                  keyboardType="numbers-and-punctuation"
                  autoCorrect={false}
                  style={styles.input}
                  onSubmitEditing={addManual}
                />
                <Pressable style={styles.addBtn} onPress={addManual}>
                  <Text style={styles.addText}>Thêm</Text>
                </Pressable>
              </View>
              <Pressable
                style={styles.demo}
                onPress={() => {
                  tap();
                  onDemo();
                }}
              >
                <Ionicons name="play-circle" size={22} color="#fff" />
                <Text style={styles.demoText}>Chế độ dùng thử (Demo Mode)</Text>
              </Pressable>
            </View>
          }
        />
      </KeyboardAvoidingView>

      {pairing && (
        <PairingModal
          visible
          host={pairing.host}
          defaultName={pairing.model ?? pairing.name}
          onCancel={() => setPairing(null)}
          onPaired={onPaired}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8 },
  h1: { color: colors.text, fontSize: 28, fontWeight: '800' },
  error: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#2A2410', marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 14 },
  errorText: { color: colors.yellow, flex: 1, fontSize: 13 },
  repair: { color: colors.green, fontWeight: '800', fontSize: 13 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  section: { color: colors.textDim, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.key, borderRadius: 18, padding: 14 },
  itemTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  itemSub: { color: colors.textDim, fontSize: 13, marginTop: 2 },
  pairHint: { color: colors.green, fontWeight: '700' },
  empty: { color: colors.textDim, lineHeight: 20 },
  manualRow: { flexDirection: 'row', gap: 10 },
  input: { flex: 1, backgroundColor: colors.key, color: colors.text, borderRadius: 16, paddingHorizontal: 14, height: 48, fontSize: 17 },
  addBtn: { backgroundColor: colors.green, borderRadius: 16, paddingHorizontal: 20, justifyContent: 'center' },
  addText: { color: '#fff', fontWeight: '800' },
  demo: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: colors.green, marginTop: 6 },
  demoText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
