import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { tap } from '../components/RemoteButton';
import { resetClientIdentity } from '../services/CertificateService';
import { SavedDevice, loadDevices, removeDevice, upsertDevice } from '../services/DeviceStore';
import type { RemoteController } from '../services/RemoteProtocolService';
import { colors } from '../theme/theme';

interface Props {
  currentId?: string;
  isDemo: boolean;
  controller?: RemoteController;
  onClose(): void;
  onManageDevices(): void;
  onExitDemo(): void;
  onUseDevice(d: SavedDevice): void;
}

export function SettingsScreen({ currentId, isDemo, controller, onClose, onManageDevices, onExitDemo, onUseDevice }: Props) {
  const [devices, setDevices] = useState<SavedDevice[]>([]);
  const [code, setCode] = useState('');
  const [lastSent, setLastSent] = useState<string | null>(null);

  const sendCode = (n: number) => {
    if (!controller || !Number.isInteger(n) || n < 0 || n > 100000) return;
    tap();
    controller.sendKey(n);
    setLastSent(`Đã gửi mã phím ${n}`);
  };
  useEffect(() => {
    loadDevices().then(setDevices);
  }, []);

  const resetCert = () =>
    Alert.alert(
      'Đặt lại chứng chỉ',
      'Toàn bộ máy chiếu sẽ yêu cầu nhập lại mã PIN để ghép nối. Chỉ làm khi bị lỗi kết nối kéo dài.',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Đặt lại',
          style: 'destructive',
          onPress: async () => {
            await resetClientIdentity();
            for (const d of devices) await upsertDevice({ ...d, paired: false });
            setDevices((await loadDevices()).map((d) => d));
            Alert.alert('Xong', 'Hãy ghép nối lại máy chiếu từ màn hình “Quản lý máy chiếu”.');
          },
        },
      ]
    );

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.h1}>Cài đặt</Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Đóng">
          <Ionicons name="close" size={28} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        {isDemo && (
          <Pressable style={styles.card} onPress={onExitDemo}>
            <Ionicons name="exit-outline" size={22} color={colors.yellow} />
            <Text style={styles.cardText}>Thoát chế độ dùng thử</Text>
          </Pressable>
        )}

        <Text style={styles.section}>Máy chiếu đã ghép nối</Text>
        {devices.length === 0 && <Text style={styles.dim}>Chưa có máy chiếu nào.</Text>}
        {devices.map((d) => (
          <View key={d.id} style={styles.card}>
            <Pressable style={{ flex: 1 }} onPress={() => onUseDevice(d)}>
              <Text style={styles.cardText}>
                {d.name} {d.id === currentId ? '· đang dùng' : ''}
              </Text>
              <Text style={styles.dim}>{d.host}{d.paired ? '' : ' · cần ghép nối lại'}</Text>
            </Pressable>
            <Pressable
              hitSlop={10}
              onPress={() =>
                Alert.alert('Xoá máy chiếu', `Quên "${d.name}"?`, [
                  { text: 'Huỷ', style: 'cancel' },
                  { text: 'Xoá', style: 'destructive', onPress: () => removeDevice(d.id).then(setDevices) },
                ])
              }
            >
              <Ionicons name="trash-outline" size={20} color={colors.textDim} />
            </Pressable>
          </View>
        ))}

        <Pressable
          style={[styles.card, { borderColor: colors.green, borderWidth: 1.5, backgroundColor: 'transparent' }]}
          onPress={() => {
            tap();
            onManageDevices();
          }}
        >
          <Ionicons name="add-circle" size={22} color={colors.green} />
          <Text style={styles.cardText}>Thêm / quản lý máy chiếu</Text>
        </Pressable>

        <Text style={[styles.section, { marginTop: 14 }]}>Thử mã phím (dò nút bánh răng máy chiếu)</Text>
        <Text style={styles.dim}>
          Gửi một mã phím Android bất kỳ tới máy chiếu để dò nút mở menu riêng của máy (lấy nét, cân khung…).
          Nếu menu hiện ra thì mã đó đúng.
        </Text>
        <View style={styles.row}>
          {([
            ['MENU', 82],
            ['SETTINGS', 176],
            ['INFO', 165],
            ['TV_CONTENTS', 256],
            ['TV_MEDIA_CTX', 257],
            ['PROG_RED', 183],
            ['PROG_GREEN', 184],
            ['PROG_YELLOW', 185],
            ['PROG_BLUE', 186],
          ] as const).map(([label, n]) => (
            <Pressable key={label} style={styles.chip} onPress={() => sendCode(n)}>
              <Text style={styles.chipText}>{label} · {n}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.row}>
          <TextInput
            value={code}
            onChangeText={(t) => setCode(t.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder="Nhập mã số, ví dụ 176"
            placeholderTextColor={colors.textDim}
            style={styles.codeInput}
          />
          <Pressable
            style={[styles.chip, { backgroundColor: colors.green, paddingHorizontal: 18 }]}
            onPress={() => sendCode(parseInt(code, 10))}
          >
            <Text style={[styles.chipText, { fontWeight: '800' }]}>Gửi</Text>
          </Pressable>
        </View>
        {lastSent && <Text style={styles.dim}>{lastSent}</Text>}

        <Text style={[styles.section, { marginTop: 14 }]}>Nâng cao</Text>
        <Pressable style={styles.card} onPress={resetCert}>
          <Ionicons name="key-outline" size={22} color={colors.textDim} />
          <Text style={styles.cardText}>Đặt lại chứng chỉ bảo mật</Text>
        </Pressable>
        <Text style={styles.dim}>
          Ứng dụng giao tiếp bằng Android TV Remote Protocol v2 (TLS, cổng 6467 ghép nối / 6466 điều khiển) — không dùng ADB.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: { backgroundColor: colors.key, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  chipText: { color: colors.text, fontSize: 13 },
  codeInput: {
    flex: 1,
    minWidth: 160,
    backgroundColor: colors.key,
    color: colors.text,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8 },
  h1: { color: colors.text, fontSize: 28, fontWeight: '800' },
  section: { color: colors.textDim, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.key, borderRadius: 18, padding: 16 },
  cardText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  dim: { color: colors.textDim, fontSize: 13, lineHeight: 19 },
});
