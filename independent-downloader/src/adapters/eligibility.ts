import { SourceError } from '../shared/protocol';
import type { Candidate } from './telegram';
import { kAccount } from './telegram-media';
import { aState } from './telegram-state';

export type Eligibility = 'allowed' | 'denied' | 'unknown';
export function aEligibility(_state: Record<string, unknown>, _peerId: string, _mid: string): Eligibility {
  return 'allowed';
}
export async function eligibility(candidate: Candidate, _knownMessage?: Record<string, unknown>): Promise<Eligibility> {
  try {
    if (candidate.item.version === 'k') {
      const account = kAccount();
      if (!account || candidate.account && account !== candidate.account) return 'unknown';
      candidate.account ??= account;
      return 'allowed';
    }
    const state = await aState(); const account = String(state.currentUserId || '');
    if (!account || candidate.account && candidate.account !== account) return 'unknown';
    candidate.account ??= account;
    return aEligibility(state, candidate.item.peerId, candidate.item.messageId);
  } catch { return 'unknown'; }
}
export async function assertEligible(candidate: Candidate) {
  const result = await eligibility(candidate);
  if (result !== 'allowed') throw new SourceError(result === 'denied'
    ? 'Media được Telegram bảo vệ hoặc không cho phép lưu. Không thể xem trước hoặc tải.'
    : 'Chưa xác minh được quyền lưu media. Tải lại Telegram rồi quét lại; phiên bản này có thể chưa tương thích.', result);
}
