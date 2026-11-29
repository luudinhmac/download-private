import { isRecord, safeFilename } from '../shared/protocol';
import { currentPeerId, pageScope, type Candidate } from './telegram';
import { kAccount, kManager, kMessage, mediaKind, messageMedia } from './telegram-media';
import { eligibility } from './eligibility';

export const HISTORY_PAGE_SIZE = 50;
const cooldowns = new WeakMap<Record<string, unknown>, Map<string, number>>();

/** One selected chat/account per connection; cursors commit only after a complete page. */
export class HistoryScanner {
  private readonly scope: string;
  private readonly peerId: string;
  private readonly account: string;
  private readonly manager: Record<string, unknown>;
  private cursor = 0;
  private ended = false;
  private closed = false;
  private retryAfter = 0;
  private readonly seen = new Set<string>();

  constructor() {
    if (!location.pathname.startsWith('/k')) throw new Error('Quét lịch sử hiện hỗ trợ Telegram Web K. Mở web.telegram.org/k để dùng; Web A vẫn có Quét đang hiện.');
    this.scope = pageScope(); this.peerId = currentPeerId(); this.account = kAccount(); this.manager = kManager();
    if (!/^-?\d+$/.test(this.peerId) || !Number.isSafeInteger(Number(this.peerId)) || !Number(this.peerId)) throw new Error('Mở group hoặc chat cần quét trong Telegram Web K trước.');
    if (typeof this.manager.getHistory !== 'function' || typeof this.manager.getMessageByPeer !== 'function') throw new Error('Phiên bản Telegram Web K này chưa có giao diện quét lịch sử tương thích. Hãy tải lại tab hoặc dùng Quét đang hiện.');
  }
  close() { this.closed = true; }
  private check() {
    if (this.closed || pageScope() !== this.scope || kManager() !== this.manager || kAccount() !== this.account) throw new Error('Group hoặc tài khoản đã thay đổi. Bấm Quét lịch sử để bắt đầu lại.');
  }
  async next(): Promise<{ candidates: Candidate[]; hasMore: boolean }> {
    this.check();
    const retryAfter = Math.max(this.retryAfter, cooldowns.get(this.manager)?.get(this.account) || 0);
    if (Date.now() < retryAfter) throw new Error(`Telegram yêu cầu chờ ${Math.ceil((retryAfter - Date.now()) / 1000)} giây rồi bấm Quét tiếp.`);
    if (this.ended) return { candidates: [], hasMore: false };
    try {
      const getHistory = this.manager.getHistory;
      if (typeof getHistory !== 'function') throw new Error('History interface unavailable');
      const result: unknown = await getHistory.call(this.manager, {
        peerId: Number(this.peerId), offsetId: this.cursor, limit: HISTORY_PAGE_SIZE,
        inputFilter: { _: 'inputMessagesFilterPhotoVideo' }, fetchIfWasNotFetched: true,
      });
      this.check();
      if (!isRecord(result) || !Array.isArray(result.history) || result.history.length > 200 || !result.history.every(value => Number.isSafeInteger(value) && Number(value) > 0)) throw new Error('Telegram trả về trang lịch sử không hợp lệ. Chưa thay đổi vị trí quét.');
      const mids = Array.from(new Set(result.history as number[]));
      const isEnd = isRecord(result.isEnd) && (result.isEnd.top === true || result.isEnd.both === true);
      const cursor = mids.length ? Math.min(...mids) : this.cursor;
      if (!isEnd && (!mids.length || this.cursor && cursor >= this.cursor)) throw new Error('Trang lịch sử chưa tiến tới tin cũ hơn. Thử Quét tiếp sau hoặc bắt đầu quét lại.');
      const candidates: Candidate[] = [];
      // Bound concurrent worker-cache reads; do not copy message text to the extension.
      for (let index = 0; index < mids.length; index += 4) {
        const batch = await Promise.all(mids.slice(index, index + 4).map(async mid => {
          const message = await kMessage({ peerId: this.peerId, messageId: String(mid) }, false);
          this.check();
          const selected = messageMedia(message); if (!selected) return null;
          const kind = mediaKind(selected.media, selected.photo); if (!kind) return null;
          const mediaId = String(selected.media.id);
          if (!/^-?\d{1,24}$/.test(mediaId)) throw new Error('Invalid Telegram media identity');
          const id = `k:${this.peerId}:${mid}:${kind}:${mediaId}`;
          if (this.seen.has(id)) return null;
          const attributes = Array.isArray(selected.media.attributes) ? selected.media.attributes : [];
          const filename = attributes.find(value => isRecord(value) && value._ === 'documentAttributeFilename');
          const name = selected.media.file_name || (isRecord(filename) ? filename.file_name : '') || `telegram-${mid}.${kind === 'image' ? 'jpg' : 'mp4'}`;
          const candidate: Candidate = { item: { id, name: safeFilename(String(name)), kind, version: 'k' as const, messageId: String(mid), peerId: this.peerId },
            scope: this.scope, history: { manager: this.manager, account: this.account, mediaId } };
          candidate.item.eligibility = await eligibility(candidate, message); this.check(); return candidate;
        }));
        for (const candidate of batch) if (candidate) candidates.push(candidate);
      }
      this.check();
      for (const candidate of candidates) this.seen.add(candidate.item.id);
      this.cursor = cursor; this.ended = isEnd;
      return { candidates, hasMore: !this.ended };
    } catch (error) {
      const text = error instanceof Error ? error.message : isRecord(error) ? String(error.type || error.message || '') : String(error);
      const flood = /FLOOD(?:_PREMIUM)?_WAIT_(\d+)/.exec(text);
      if (flood) {
        const seconds = Number(flood[1]); this.retryAfter = Date.now() + seconds * 1000;
        let waits = cooldowns.get(this.manager);
        if (!waits) { waits = new Map(); cooldowns.set(this.manager, waits); }
        waits.set(this.account, this.retryAfter);
        throw new Error(`Telegram yêu cầu chờ ${seconds} giây rồi bấm Quét tiếp. Danh sách đã quét được giữ lại.`);
      }
      throw error instanceof Error ? error : new Error(text || 'Không đọc được lịch sử Telegram.');
    }
  }
}
