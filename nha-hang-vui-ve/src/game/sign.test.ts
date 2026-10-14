import { describe, expect, it } from 'vitest';
import { updateSign } from './actions';
import { deserialize } from './save';
import { DEFAULT_SIGN, normalizeSignText, readSign, SIGN_TEXT_MAX, SIGN_X_MAX, SIGN_X_MIN } from './sign';
import { createInitialState } from './state';

const T0 = 1_000_000;

describe('biển hiệu', () => {
  it('nhà hàng mới có biển hiệu mặc định', () => {
    expect(createInitialState(T0).sign).toEqual(DEFAULT_SIGN);
  });

  it('chuẩn hóa tên: bỏ ký tự điều khiển, gộp khoảng trắng, giới hạn độ dài theo ký tự hiển thị', () => {
    expect(normalizeSignText('  Quán​   Bà\nTư  ')).toBe('Quán Bà Tư');
    const long = '🍜'.repeat(40);
    expect(Array.from(normalizeSignText(long))).toHaveLength(SIGN_TEXT_MAX);
    // Không cắt đôi emoji (cặp surrogate).
    expect(normalizeSignText(long).endsWith('🍜')).toBe(true);
  });

  it('sửa tên, màu, biểu tượng, vị trí', () => {
    const result = updateSign(createInitialState(T0), { text: 'Phở Cô Ba', color: 'blue', icon: '🍲', x: 30 });
    expect(result.ok && result.state.sign).toEqual({ text: 'Phở Cô Ba', color: 'blue', icon: '🍲', x: 30 });
  });

  it('vị trí được giữ trong mặt tiền', () => {
    const start = createInitialState(T0);
    const left = updateSign(start, { x: -50 });
    const right = updateSign(start, { x: 500 });
    expect(left.ok && left.state.sign.x).toBe(SIGN_X_MIN);
    expect(right.ok && right.state.sign.x).toBe(SIGN_X_MAX);
  });

  it('từ chối giá trị không hợp lệ', () => {
    const start = createInitialState(T0);
    expect(updateSign(start, { text: '   ' }).ok).toBe(false);
    expect(updateSign(start, { color: 'hồng-cánh-sen' }).ok).toBe(false);
    expect(updateSign(start, { icon: '<script>' }).ok).toBe(false);
    expect(updateSign(start, { x: Number.NaN }).ok).toBe(false);
    expect(updateSign(start, { text: 42 }).ok).toBe(false);
  });

  it('dữ liệu biển hiệu lỗi trong bản lưu được thay bằng mặc định', () => {
    expect(readSign({ text: '', color: 'x', icon: 'y', x: 'z' })).toEqual(DEFAULT_SIGN);
    expect(readSign(null)).toEqual(DEFAULT_SIGN);
  });

  it('bản lưu v5 (chưa có biển hiệu) được nâng cấp với biển mặc định', () => {
    const { sign: _sign, ...rest } = createInitialState(T0);
    const v5 = { ...rest, version: 5 };
    const state = deserialize(JSON.stringify(v5), T0)!;
    expect(state.sign).toEqual(DEFAULT_SIGN);
  });

  it('lưu rồi đọc lại giữ nguyên biển hiệu tự đặt', () => {
    const result = updateSign(createInitialState(T0), { text: 'Cơm Tấm <b>Sài Gòn</b>', x: 70 });
    if (!result.ok) throw new Error(result.error);
    expect(deserialize(JSON.stringify(result.state), T0)!.sign).toEqual(result.state.sign);
  });
});
