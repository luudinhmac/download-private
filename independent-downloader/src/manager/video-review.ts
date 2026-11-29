import { browser, type Browser } from 'wxt/browser';
import { isRecord, type MediaItem } from '../shared/protocol';
import { PLAYBACK_PATH, PLAYBACK_PORT, validPlaybackInfo } from '../shared/playback';
import type { MediaClient } from './client';

interface ReviewElements {
  frame: HTMLElement; video: HTMLVideoElement; play: HTMLButtonElement; stop: HTMLButtonElement; status: HTMLElement;
}

export class VideoReview {
  private readonly ui: ReviewElements;
  private source: MediaClient | undefined;
  private item: MediaItem | undefined;
  private token = '';
  private port: Browser.runtime.Port | undefined;
  private disabled = false;
  private sequence = 0;
  private cancelReady: (() => void) | undefined;

  constructor(ui: ReviewElements) {
    this.ui = ui;
    ui.play.addEventListener('click', () => { void this.play(); });
    ui.stop.addEventListener('click', () => this.stop());
    ui.video.addEventListener('error', () => {
      if (this.token) this.fail('Không phát được video hoặc codec này. Bạn vẫn có thể tải file để mở trên máy.');
    });
  }
  select(item: MediaItem | undefined, source: MediaClient | undefined) {
    if (this.item?.id !== item?.id || this.source !== source) this.stop();
    this.item = item; this.source = source;
    this.ui.play.hidden = item?.kind !== 'video'; this.ui.status.hidden = item?.kind !== 'video';
    this.setDisabled(this.disabled);
  }
  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    this.ui.play.disabled = disabled || !this.source?.connected || this.item?.kind !== 'video' || !!this.token;
  }
  stop(message = 'Chỉ lấy dữ liệu video khi bấm Phát thử.') {
    this.sequence++;
    const token = this.token; const source = this.source;
    this.token = '';
    this.cancelReady?.(); this.cancelReady = undefined;
    this.port?.disconnect(); this.port = undefined;
    this.ui.video.pause(); this.ui.video.removeAttribute('src'); this.ui.video.load(); this.ui.video.hidden = true;
    this.ui.frame.classList.remove('video-active'); this.ui.stop.hidden = true;
    this.ui.status.textContent = message; this.ui.status.dataset.state = 'idle';
    if (token) void source?.request({ action: 'playback-close', playbackId: token }).catch(() => {});
    this.setDisabled(this.disabled);
  }
  private fail(message: string) { this.stop(message); this.ui.status.dataset.state = 'failed'; }
  private async play() {
    if (this.disabled || this.token || !this.source?.connected || this.item?.kind !== 'video') return;
    const source = this.source; const item = this.item;
    this.stop();
    const sequence = this.sequence;
    const token = crypto.randomUUID(); this.token = token;
    this.ui.stop.hidden = false; this.ui.status.textContent = 'Đang chuẩn bị phát video…';
    this.ui.status.dataset.state = 'loading'; this.setDisabled(this.disabled);
    try {
      const info = await source.request({ action: 'playback-open', mediaId: item.id, playbackId: token });
      if (sequence !== this.sequence) return;
      if (!validPlaybackInfo(info)) throw new Error('Invalid video metadata');
      const port = browser.runtime.connect({ name: PLAYBACK_PORT }); this.port = port;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Không kết nối được player. Đóng review rồi thử lại.')), 10_000);
        this.cancelReady = () => { clearTimeout(timer); reject(new Error('Video review closed')); };
        port.onDisconnect.addListener(() => {
          clearTimeout(timer); reject(new Error('Player đã ngắt kết nối.'));
          if (this.token === token) this.fail('Player đã ngắt kết nối. Bấm Phát thử để mở lại.');
        });
        port.onMessage.addListener(message => {
          if (!isRecord(message) || message.token !== token || this.token !== token) return;
          if (message.action === 'ready') { clearTimeout(timer); this.cancelReady = undefined; resolve(); }
          else if (message.action === 'read' && typeof message.id === 'string' && Number.isSafeInteger(message.offset) && Number.isSafeInteger(message.length)) {
            const id = message.id;
            void source.request({ action: 'playback-read', playbackId: token, requestId: id, offset: Number(message.offset), length: Number(message.length) })
              .then(value => { if (this.token === token) port.postMessage({ id, ok: true, value }); }, error => {
                if (this.token === token) port.postMessage({ id, ok: false, error: error instanceof Error ? error.message : 'Video read failed' });
              }).catch(() => {});
          } else if (message.action === 'abort' && typeof message.id === 'string') {
            void source.request({ action: 'playback-abort', playbackId: token, requestId: message.id }).catch(() => {});
          } else if (message.action === 'error') this.fail(typeof message.error === 'string' ? message.error : 'Không đọc được video.');
        });
        port.postMessage({ action: 'register', token, info });
      });
      if (sequence !== this.sequence) return;
      this.ui.frame.classList.add('video-active'); this.ui.video.hidden = false;
      this.ui.video.src = new URL(`${PLAYBACK_PATH}${token}`, browser.runtime.getURL('/')).href;
      this.ui.status.textContent = info.sourceMode === 'client-blob'
        ? 'Nguồn dự phòng đã chuẩn bị video nhỏ trước khi phát.' : 'Đang phát theo từng phần. Có thể pause, tua hoặc mở toàn màn hình.';
      this.ui.status.dataset.state = 'ready';
      try { await this.ui.video.play(); }
      catch (error) {
        if (sequence !== this.sequence) return;
        if (error instanceof DOMException && error.name === 'NotAllowedError') this.ui.status.textContent = 'Bấm ▶ trong player để phát video.';
        else throw error;
      }
    } catch (error) {
      if (sequence === this.sequence) this.fail(error instanceof Error ? error.message : 'Không chuẩn bị được video.');
    }
  }
}
