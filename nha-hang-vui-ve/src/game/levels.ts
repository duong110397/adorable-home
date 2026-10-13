/** Tổng XP cần để đạt `level` (cấp 1 = 0 XP). */
export function xpForLevel(level: number): number {
  return 25 * (level - 1) * level;
}

export function levelFromXp(xp: number): number {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  return level;
}

export interface LevelProgress {
  readonly level: number;
  readonly current: number;
  readonly needed: number;
}

export function levelProgress(xp: number): LevelProgress {
  const level = levelFromXp(xp);
  const floor = xpForLevel(level);
  return { level, current: xp - floor, needed: xpForLevel(level + 1) - floor };
}
