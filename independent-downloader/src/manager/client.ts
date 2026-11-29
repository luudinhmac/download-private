import { browser, type Browser } from 'wxt/browser';
import { PORT_NAME, isRecord, SourceError, type Command } from '../shared/protocol';

export class MediaClient {
  private readonly port: Browser.runtime.Port;
  private sequence = 0;
  private closed = false;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();

  get connected(): boolean { return !this.closed; }

  constructor(tabId: number, onDisconnect?: () => void) {
    this.port = browser.tabs.connect(tabId, { name: PORT_NAME });
    this.port.onMessage.addListener(response => {
      if (!isRecord(response) || typeof response.id !== 'number') return;
      const pending = this.pending.get(response.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(response.id);
      if (response.ok === true) pending.resolve(response.value);
      else pending.reject(new SourceError(typeof response.error === 'string' ? response.error.slice(0,600) : 'Invalid response', response.errorCode === 'denied' || response.errorCode === 'unknown' ? response.errorCode : 'operation'));
    });
    this.port.onDisconnect.addListener(() => {
      this.failAll(new Error('Source tab disconnected; scan again'));
      onDisconnect?.();
    });
  }

  request(command: Command): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error('Source connection is closed'));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Source operation timed out'));
        this.disconnect();
      }, 60_000);
      this.pending.set(id, { resolve, reject, timer });
      try { this.port.postMessage({ id, command }); }
      catch { clearTimeout(timer); this.pending.delete(id); reject(new Error('Source connection is closed')); }
    });
  }

  disconnect() { this.port.disconnect(); this.failAll(new Error('Source connection closed')); }

  private failAll(error: Error) {
    this.closed = true;
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
  }
}
