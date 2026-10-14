import { describe, expect, it } from 'vitest';
import { CYCLE_MS, PHASE_MS, skyAt, TRANSITION_MS } from './daynight';

const START = 1_800_000_000_000 - (1_800_000_000_000 % CYCLE_MS); // đầu một chu kỳ

describe('chu kỳ ngày đêm 30 phút', () => {
  it('30 phút ngày rồi 30 phút đêm, luân phiên', () => {
    expect(skyAt(START).phase).toBe('day');
    expect(skyAt(START + PHASE_MS - 1).phase).toBe('day');
    expect(skyAt(START + PHASE_MS).phase).toBe('night');
    expect(skyAt(START + CYCLE_MS - 1).phase).toBe('night');
    expect(skyAt(START + CYCLE_MS).phase).toBe('day');
  });

  it('ban ngày sáng hẳn, ban đêm tối hẳn', () => {
    expect(skyAt(START + PHASE_MS / 2)).toMatchObject({ darkness: 0, time: 'day' });
    expect(skyAt(START + PHASE_MS + PHASE_MS / 2)).toMatchObject({ darkness: 1, time: 'night' });
  });

  it('hoàng hôn và bình minh chuyển mượt, không nhảy cóc', () => {
    let previous = skyAt(START + PHASE_MS - TRANSITION_MS - 1000).darkness;
    for (let t = START + PHASE_MS - TRANSITION_MS; t <= START + PHASE_MS + 1000; t += 1000) {
      const { darkness } = skyAt(t);
      expect(darkness).toBeGreaterThanOrEqual(previous);
      expect(darkness - previous).toBeLessThan(0.05);
      previous = darkness;
    }
    expect(skyAt(START + PHASE_MS - TRANSITION_MS / 2).glow).toBeCloseTo(1, 1);
    expect(skyAt(START + CYCLE_MS - TRANSITION_MS / 2).time).toBe('evening');
  });

  it('mặt trời đi từ trái sang phải theo vòng cung, ban đêm khuất; mặt trăng ngược lại', () => {
    const rise = skyAt(START).sun;
    const noon = skyAt(START + PHASE_MS / 2).sun;
    const set = skyAt(START + PHASE_MS - 1).sun;
    expect(rise.x).toBeLessThan(noon.x);
    expect(noon.x).toBeLessThan(set.x);
    expect(noon.y).toBeLessThan(rise.y); // giữa trưa lên cao nhất
    expect(skyAt(START + PHASE_MS / 2).moon.y).toBeGreaterThan(100);
    expect(skyAt(START + PHASE_MS * 1.5).sun.y).toBeGreaterThan(100);
    expect(skyAt(START + PHASE_MS * 1.5).moon.y).toBeLessThan(30);
  });
});
