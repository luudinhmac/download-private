import type { MediaItem } from "../shared/protocol";
import { icon } from "../ui/icons";
import { isThumbnail } from "../shared/thumbnail";

export type TaskState =
  | "queued"
  | "resolving"
  | "transferring"
  | "completed"
  | "failed"
  | "cancelled";
export interface DownloadTask {
  item: MediaItem;
  name: string;
  state: TaskState;
  bytes: number;
  total: number;
  startedAt: number;
  finishedAt?: number;
  error?: string;
}
const labels: Record<TaskState, string> = {
  queued: "Chờ tải",
  resolving: "Đang chuẩn bị",
  transferring: "Đang tải",
  completed: "Đã lưu",
  failed: "Lỗi",
  cancelled: "Đã hủy",
};
export class TaskBoard {
  clearCompleted() { this.tasks = this.tasks.filter(task => task.state !== 'completed'); this.render(); }
  tasks: DownloadTask[] = [];
  readonly history: DownloadTask[] = [];
  private readonly rows = new Map<DownloadTask, HTMLElement>();
  private readonly queue: HTMLElement;
  private readonly historyList: HTMLElement;
  private lastRender = 0;
  private readonly thumbnail: (item: MediaItem) => Promise<unknown>;
  constructor(
    queue: HTMLElement,
    history: HTMLElement,
    thumbnail: (item: MediaItem) => Promise<unknown> = async () => null,
  ) {
    this.queue = queue;
    this.historyList = history;
    this.thumbnail = thumbnail;
  }
  start(items: MediaItem[]) {
    this.tasks = items.map((item) => ({
      item,
      name: item.name,
      state: "queued",
      bytes: 0,
      total: 0,
      startedAt: 0,
    }));
    this.render();
  }
  update(index: number, change: Partial<Omit<DownloadTask, "item">>) {
    const task = this.tasks[index];
    if (!task) return;
    const previous = task.state;
    Object.assign(task, change);
    if (previous !== "completed" && task.state === "completed") {
      task.finishedAt = Date.now();
      this.history.unshift({ ...task });
      this.history.splice(200);
      this.renderHistory();
    }
    if (previous !== task.state || Date.now() - this.lastRender > 200) {
      if (this.rows.has(task))
        this.paint(this.rows.get(task) as HTMLElement, task);
      else this.render();
      this.lastRender = Date.now();
    }
  }
  cancelQueued() {
    for (const task of this.tasks)
      if (task.state === "queued") task.state = "cancelled";
    this.render();
  }
  failedItems() {
    return this.tasks
      .filter((task) => task.state === "failed")
      .map((task) => task.item);
  }
  clearHistory() {
    this.history.length = 0;
    this.renderHistory();
  }
  clearThumbnails() {
    for (const image of [
      ...this.queue.querySelectorAll("img"),
      ...this.historyList.querySelectorAll("img"),
    ])
      image.remove();
  }
  private make(task: DownloadTask): HTMLElement {
    const row = document.createElement("li");
    row.className = "download-row";
    row.dataset.mediaId = task.item.id;
    const type = document.createElement("span");
    type.className = "download-type";
    type.append(icon(task.item.kind));
    void this.thumbnail(task.item).then((thumbnail) => {
      if (!row.isConnected || !isThumbnail(thumbnail)) return;
      const image = document.createElement("img");
      image.src = thumbnail.dataUrl;
      image.alt = "";
      image.loading = "lazy";
      type.append(image);
    });
    const body = document.createElement("div");
    const title = document.createElement("strong");
    const detail = document.createElement("p");
    const bar = document.createElement("progress");
    bar.setAttribute("aria-label", `Tiến độ ${task.name}`);
    const badge = document.createElement("span");
    badge.className = "badge";
    body.append(title, detail, bar);
    row.append(type, body, badge);
    this.paint(row, task);
    return row;
  }
  private paint(row: HTMLElement, task: DownloadTask) {
    row.dataset.state = task.state;
    const title = row.querySelector("strong");
    if (title) title.textContent = task.name;
    const detail = row.querySelector("p");
    if (detail)
      detail.textContent =
        task.error ||
        (task.total
          ? `${task.bytes.toLocaleString()} / ${task.total.toLocaleString()} byte`
          : "Dung lượng chưa xác định");
    const bar = row.querySelector("progress");
    if (bar) {
      bar.hidden = !["transferring", "resolving"].includes(task.state);
      bar.max = task.total || 1;
      if (task.total) bar.value = task.bytes;
      else bar.removeAttribute("value");
    }
    const badge = row.querySelector(".badge");
    if (badge) badge.textContent = labels[task.state];
  }
  private render() {
    this.rows.clear();
    const fragment = document.createDocumentFragment();
    const visible = this.tasks.slice(0, 100);
    const active = this.tasks.find(
      (task) => task.state === "transferring" || task.state === "resolving",
    );
    if (active && !visible.includes(active)) visible.push(active);
    for (const task of visible) {
      const row = this.make(task);
      this.rows.set(task, row);
      fragment.append(row);
    }
    if (this.tasks.length > visible.length) {
      const note = document.createElement("li");
      note.className = "notice";
      note.textContent = `Hiển thị ${visible.length}/${this.tasks.length} mục và tác vụ đang chạy. Hủy hàng đợi áp dụng cho toàn bộ lượt.`;
      fragment.append(note);
    }
    this.queue.replaceChildren(fragment);
  }
  private renderHistory() {
    this.historyList.replaceChildren(
      ...this.history.map((task) => this.make(task)),
    );
  }
}
