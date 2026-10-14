import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8');

describe('style.css', () => {
  it('mọi chú thích đều được đóng (chú thích hở sẽ "nuốt" các quy tắc phía sau)', () => {
    let pos = 0;
    for (;;) {
      const open = css.indexOf('/*', pos);
      if (open < 0) break;
      const close = css.indexOf('*/', open + 2);
      const nextOpen = css.indexOf('/*', open + 2);
      const line = css.slice(0, open).split('\n').length;
      expect(close, `chú thích ở dòng ${line} không có */`).toBeGreaterThan(open);
      if (nextOpen >= 0) expect(nextOpen, `chú thích ở dòng ${line} chưa đóng trước chú thích kế tiếp`).toBeGreaterThan(close);
      pos = close + 2;
    }
  });

  it('ngoặc nhọn cân bằng', () => {
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const opens = (withoutComments.match(/\{/g) ?? []).length;
    const closes = (withoutComments.match(/\}/g) ?? []).length;
    expect(opens).toBe(closes);
  });
});
