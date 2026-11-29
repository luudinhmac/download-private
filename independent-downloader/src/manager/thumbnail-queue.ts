import type { MediaItem } from '../shared/protocol';
import { isThumbnail, type Thumbnail } from '../shared/thumbnail';

type Loader = (item: MediaItem) => Promise<unknown>;
interface Job { item: MediaItem; epoch: number; loader: Loader; resolve: (value: Thumbnail | null) => void }

/** A bounded, session-local queue shared by gallery cards and selected preview. */
export class ThumbnailQueue {
  private epoch = 0;
  private active = 0;
  private jobs: Job[] = [];
  private cache = new Map<string, Promise<Thumbnail | null>>();
  private readonly pending = new Set<string>();
  private readonly sizes = new Map<string, number>();
  private loader: Loader = async () => null;

  configure(loader: Loader) {
    this.epoch++; this.loader = loader;
    for (const job of this.jobs) job.resolve(null);
    this.jobs = []; this.cache.clear(); this.pending.clear(); this.sizes.clear();
  }

  clear() { this.configure(this.loader); }
  cached(id: string): Promise<Thumbnail | null> { return this.cache.get(id) || Promise.resolve(null); }
  retainQueued(ids: Set<string>) {
    this.jobs = this.jobs.filter(job => {
      if (ids.has(job.item.id)) return true;
      this.cache.delete(job.item.id); this.pending.delete(job.item.id); job.resolve(null); return false;
    });
  }

  request(item: MediaItem, priority = false): Promise<Thumbnail | null> {
    const cached = this.cache.get(item.id);
    if (cached) {
      this.cache.delete(item.id); this.cache.set(item.id, cached);
      if (priority) {
        const index = this.jobs.findIndex(job => job.item.id === item.id);
        if (index > 0) { const [job] = this.jobs.splice(index, 1); if (job) this.jobs.unshift(job); }
      }
      return cached;
    }
    const promise = new Promise<Thumbnail | null>(resolve => {
      const job = { item, epoch: this.epoch, loader: this.loader, resolve };
      if (priority) this.jobs.unshift(job); else this.jobs.push(job);
    });
    this.cache.set(item.id, promise);
    this.pending.add(item.id);
    this.drain();
    return promise;
  }

  private drain() {
    while (this.active < 2 && this.jobs.length) {
      const job = this.jobs.shift(); if (!job) break;
      this.active++;
      void Promise.resolve().then(() => job.loader(job.item))
        .then(value => {
          const thumbnail = job.epoch === this.epoch && isThumbnail(value) ? value : null;
          if (job.epoch === this.epoch) {
            this.pending.delete(job.item.id);
            if (!thumbnail) this.cache.delete(job.item.id);
            else { this.sizes.set(job.item.id, thumbnail.dataUrl.length); this.trim(); }
          }
          job.resolve(thumbnail);
        }, () => {
          if (job.epoch === this.epoch) { this.cache.delete(job.item.id); this.pending.delete(job.item.id); }
          job.resolve(null);
        })
        .finally(() => { this.active--; this.drain(); });
    }
  }

  private trim() {
    let completed = this.cache.size - this.pending.size;
    let bytes = [...this.sizes.values()].reduce((sum, size) => sum + size, 0);
    for (const id of this.cache.keys()) {
      if (completed <= 96 && bytes <= 4 * 1024 * 1024) break;
      if (!this.pending.has(id)) { this.cache.delete(id); bytes -= this.sizes.get(id) || 0; this.sizes.delete(id); completed--; }
    }
  }
}
