// Dark, quiet palette with one red accent, in the spirit of The Shadow Routine.
export const colors = {
  bg: '#0b0b0c',
  card: '#161618',
  cardHi: '#1f1f22',
  line: '#2a2a2e',
  text: '#f2f2f2',
  dim: '#9a9aa2',
  faint: '#5d5d66',
  accent: '#d3302f',
  passed: '#e8e8e8',
  claimed: '#b8a16a',
  available: '#6f9e7a',
  locked: '#3a3a40',
  dimmed: '#6b5f55',
  warn: '#d19a3a',
};

export const statusColor: Record<string, string> = {
  passed: colors.passed, claimed: colors.claimed, available: colors.available, locked: colors.locked, dimmed: colors.dimmed,
};

export const space = (n: number) => n * 4;
