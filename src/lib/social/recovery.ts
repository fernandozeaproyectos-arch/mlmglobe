export const SOCIAL_LOOKBACK_DAYS = 14;
export function socialRetryDue(pkg: { attempts?: number; next_attempt_at?: string | null; updated_at?: string }, now = Date.now()) {
  if (pkg.next_attempt_at) return Date.parse(pkg.next_attempt_at) <= now;
  return (pkg.attempts ?? 0) < 3 || (!!pkg.updated_at && now - Date.parse(pkg.updated_at) >= 24 * 3600_000);
}
export function socialRetryAt(attempts: number, now = Date.now()) {
  return new Date(now + Math.min(60, 5 * 3 ** Math.max(0, attempts - 1)) * 60_000).toISOString();
}
export function instagramAuthError(message: string) {
  return /Instagram \[(?:401|403)\]|"code"\s*:\s*190|expired.*token|invalid.*(?:token|oauth)|missing access token/i.test(message);
}
