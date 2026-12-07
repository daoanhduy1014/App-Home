import AsyncStorage from '@react-native-async-storage/async-storage';

export interface SavedDevice {
  id: string; // ip:cổng — khoá duy nhất
  name: string; // "Phòng khách"
  model?: string; // tên mDNS, ví dụ "E3 Pro"
  host: string;
  paired: boolean;
}

const KEY = 'etoe.devices.v1';
const LAST = 'etoe.lastDevice.v1';

export async function loadDevices(): Promise<SavedDevice[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SavedDevice[]) : [];
  } catch {
    return [];
  }
}

async function persist(list: SavedDevice[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(list));
}

export async function upsertDevice(device: SavedDevice): Promise<SavedDevice[]> {
  const list = await loadDevices();
  const i = list.findIndex((d) => d.id === device.id);
  if (i >= 0) list[i] = { ...list[i], ...device };
  else list.push(device);
  await persist(list);
  return list;
}

export async function removeDevice(id: string): Promise<SavedDevice[]> {
  const list = (await loadDevices()).filter((d) => d.id !== id);
  await persist(list);
  const last = await AsyncStorage.getItem(LAST);
  if (last === id) await AsyncStorage.removeItem(LAST);
  return list;
}

export const setLastDevice = (id: string) => AsyncStorage.setItem(LAST, id);
export const getLastDevice = () => AsyncStorage.getItem(LAST);
