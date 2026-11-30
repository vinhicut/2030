/**
 * Shared Admin API Client cho Không gian Quản trị Tử Vi Hồng Ân.
 * Tự động gắn Authorization Bearer, Header X-Requested-With (chống CSRF)
 * và chuẩn hóa xử lý lỗi (bao gồm 409 VERSION_CONFLICT).
 */

export function getAdminHeaders(extra = {}) {
  const token = localStorage.getItem('tuvi_token') || '';
  return {
    Authorization: `Bearer ${token}`,
    'X-Requested-With': 'TuViAdminConsole',
    ...extra,
  };
}

export async function adminRequest(url, { method = 'GET', body, signal, headers = {} } = {}) {
  const init = {
    method,
    headers: getAdminHeaders(body !== undefined ? { 'Content-Type': 'application/json', ...headers } : headers),
    signal,
  };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(payload?.message || `Yêu cầu thất bại (HTTP ${response.status}).`);
    err.status = response.status;
    err.code = payload?.code || '';
    err.payload = payload;
    throw err;
  }
  return payload;
}

export function formatDateTimeVN(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateVN(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatVND(amount) {
  const num = Number(amount || 0);
  return `${num.toLocaleString('vi-VN')}đ`;
}

export function formatBirthSummary(obj = {}) {
  const day = obj.ngay_sinh ?? obj.day ?? '';
  const month = obj.thang_sinh ?? obj.month ?? '';
  const year = obj.nam_sinh ?? obj.year ?? '';
  const datePart = [day, month, year].filter((x) => x !== '' && x !== undefined && x !== null).join('/');
  const hour = obj.gio_sinh ?? obj.hour ?? 0;
  const minute = obj.phut_sinh ?? obj.minute ?? 0;
  const timePart = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const gender = obj.gioi_tinh || obj.gender || '';
  const cal = obj.loai_lich === 'am_lich' || obj.is_solar === false || obj.isSolar === false ? 'Âm lịch' : 'Dương lịch';
  return [datePart, timePart, gender, cal].filter(Boolean).join(' · ');
}
