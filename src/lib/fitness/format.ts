/** "6:53 /km", or null when there is no pace. */
export function formatPace(minutesPerKm: number | undefined): string | null {
  if (!minutesPerKm || minutesPerKm <= 0 || !Number.isFinite(minutesPerKm)) return null;
  const seconds = Math.round(minutesPerKm * 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} /km`;
}

/** "3.2 km" */
export function formatKm(km: number): string {
  return `${km.toLocaleString(undefined, { maximumFractionDigits: 2 })} km`;
}

/** "1 session", "2 sessions" */
export function countLabel(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}
