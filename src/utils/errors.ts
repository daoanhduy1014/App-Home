/** Chuyển mọi loại lỗi (Error, chuỗi, object từ native) thành câu đọc được. */
export function describeError(e: unknown): string {
  if (e == null) return 'Lỗi không rõ';
  if (typeof e === 'string') return e || 'Lỗi không rõ';
  if (e instanceof Error) {
    const code = (e as { code?: string | number }).code;
    const msg = e.message || e.name || 'Lỗi không rõ';
    return code !== undefined ? `${msg} (mã ${code})` : msg;
  }
  try {
    const o = e as Record<string, unknown>;
    const msg = (o.message ?? o.error ?? o.reason) as string | undefined;
    return msg ? String(msg) : JSON.stringify(e);
  } catch {
    return String(e);
  }
}
