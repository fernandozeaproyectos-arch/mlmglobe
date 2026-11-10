import { expect,it } from 'vitest';
import { SOCIAL_LOOKBACK_DAYS,socialRetryDue,socialRetryAt,instagramAuthError } from './recovery';
it('recovers an outage longer than three days',()=>expect(SOCIAL_LOOKBACK_DAYS).toBeGreaterThanOrEqual(5));
it('retries after bounded backoff without permanently excluding a third failure',()=>{
 const now=Date.now();expect(socialRetryDue({attempts:3,next_attempt_at:new Date(now-1).toISOString()},now)).toBe(true);
 expect(socialRetryDue({attempts:3,next_attempt_at:new Date(now+60000).toISOString()},now)).toBe(false);
 expect(socialRetryDue({attempts:3,updated_at:new Date(now-2*86400_000).toISOString()},now)).toBe(true);
 expect(Date.parse(socialRetryAt(10,now))-now).toBe(3600000);
});
it('distinguishes expired credentials from temporary image or API failures',()=>{
 expect(instagramAuthError('Instagram [401]: token expired')).toBe(true);
 expect(instagramAuthError('Instagram [400]: {"error":{"code":190}}')).toBe(true);
 expect(instagramAuthError('storage temporarily unavailable')).toBe(false);
 expect(instagramAuthError('Instagram [503]: upstream unavailable')).toBe(false);
});
