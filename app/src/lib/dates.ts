/** Today's date (YYYY-MM-DD) in the member's time zone. */
export function todayIn(tz: string | undefined): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: tz || undefined });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export const deviceTimeZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
};

/** Monday = 0 ... Sunday = 6 */
export const weekdayIndex = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
export const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
