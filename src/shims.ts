// Phải được import đầu tiên trong index.ts: polyfill cho node-forge / Buffer.
import 'react-native-get-random-values';
import { Buffer } from 'buffer';

const g = globalThis as unknown as { Buffer?: typeof Buffer };
if (!g.Buffer) g.Buffer = Buffer;
