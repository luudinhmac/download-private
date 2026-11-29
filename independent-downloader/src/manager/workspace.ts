import { browser, type Browser } from "wxt/browser";
import type { MediaItem } from "../shared/protocol";
import { isRecord } from "../shared/protocol";
import { DEFAULT_PREFERENCES } from "../shared/preferences";
import {
  UI_PORT,
  validUICommand,
  type UISnapshot,
} from "../shared/ui-protocol";
import { PreferenceStore } from "../ui/preferences";
import { installIcons } from "../ui/icons";
import { installDialogs, confirmAction, toast } from "../ui/dialogs";
import type { Thumbnail } from "../shared/thumbnail";
import type { MediaGallery } from "./gallery";
import { TaskBoard } from "./tasks";

const get = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
interface WorkspaceState {
  items: MediaItem[];
  selected: MediaItem | undefined;
  sourceTab: number;
  connected: boolean;
  scanning: boolean;
  running: boolean;
  status: string;
  state: string;
}
interface WorkspaceActions {
  state(): WorkspaceState;
  changed(): void;
  stopReview(): void;
  fullImage(item: MediaItem): Promise<Blob>;
  cancelImage(): void;
  retry(items: MediaItem[]): void;
}
export class Workspace {
  readonly preferences = new PreferenceStore();
  readonly tasks = new TaskBoard(
    get("queue-list"),
    get("session-history"),
    (item) => this.gallery.cachedThumbnail(item),
  );
  imageLoading = false;
  private readonly gallery: MediaGallery;
  private readonly actions: WorkspaceActions;
  private port: Browser.runtime.Port | undefined;
  private closed = false;
  private retryCount = 0;
  private publishTimer: ReturnType<typeof setTimeout> | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly thumbs = new Map<string, Thumbnail>();
  private thumbSource = 0;
  private objectUrl = "";
  private imageSequence = 0;
  private previousCount = 0;

  constructor(gallery: MediaGallery, actions: WorkspaceActions) {
    this.gallery = gallery;
    this.actions = actions;
    installIcons();
    installDialogs();
    this.installTaskActions();
    const prior = { view: "", thumbnail: "", density: "" };
    this.preferences.subscribe((value) => {
      if (prior.view !== value.view) gallery.setView(value.view);
      else if (
        prior.thumbnail !== value.thumbnail ||
        prior.density !== value.density
      )
        gallery.resize();
      Object.assign(prior, value);
      get("view-grid").setAttribute(
        "aria-pressed",
        String(value.view === "grid"),
      );
      get("view-list").setAttribute(
        "aria-pressed",
        String(value.view === "list"),
      );
    });
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      "[data-page]",
    )) {
      const label = button.textContent?.trim() || "Điều hướng";
      button.setAttribute("aria-label", label);
      button.title = label;
      button.addEventListener("click", () =>
        this.navigate(button.dataset.page || "library"),
      );
    }
    get("open-settings").setAttribute("aria-label", "Mở cài đặt");
    get("open-settings").title = "Mở cài đặt";
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      "[data-go-library]",
    ))
      button.addEventListener("click", () => this.navigate("library"));
    for (const view of ["grid", "list"] as const)
      get(`view-${view}`).addEventListener("click", () => {
        void this.preferences
          .update({ view })
          .catch(() => toast("Không lưu được chế độ hiển thị."));
      });
    get<HTMLSelectElement>("media-sort").addEventListener("change", (event) =>
      gallery.setSort((event.target as HTMLSelectElement).value),
    );
    get("theme-toggle").addEventListener("click", () => {
      void this.preferences
        .update({
          theme:
            document.documentElement.dataset.theme === "dark"
              ? "light"
              : "dark",
        })
        .catch(() => toast("Đã đổi màu trong phiên; chưa lưu được tùy chọn."));
    });
    get("open-settings").addEventListener("click", () => this.settings());
    get("save-settings").addEventListener("click", () => {
      void this.saveSettings();
    });
    get("clear-cache").addEventListener("click", () => {
      this.thumbs.clear();
      gallery.clearCache();
      this.tasks.clearThumbnails();
      toast("Đã xóa cache thumbnail trong phiên.");
    });
    get("reset-settings").addEventListener("click", () => {
      void confirmAction(
        "Khôi phục tùy chọn giao diện và tên file mặc định? Media và file đã tải không bị xóa.",
      ).then(async (yes) => {
        if (yes) {
          try {
            await this.preferences.update(DEFAULT_PREFERENCES);
            this.fillSettings();
            toast("Đã khôi phục tùy chọn.");
          } catch {
            toast("Không lưu được tùy chọn.");
          }
        }
      });
    });
    get("clear-history").addEventListener("click", () => {
      void confirmAction(
        "Xóa kết quả hiển thị trong lịch sử phiên? File trên máy được giữ nguyên.",
      ).then((yes) => {
        if (yes) {
          this.tasks.clearHistory();
          this.notify();
          toast("Đã xóa lịch sử hiển thị trong phiên.");
        }
      });
    });
    get("queue-cancel").addEventListener("click", () =>
      get<HTMLButtonElement>("cancel").click(),
    );
    get("retry-failed").addEventListener("click", () =>
      actions.retry(this.tasks.failedItems()),
    );
    get("open-preview").addEventListener("click", () => this.openPreview());
    get("media-grid").addEventListener("media-preview", () =>
      this.openPreview(),
    );
    get("preview-prev").addEventListener("click", () =>
      this.gallery.navigate(-1),
    );
    get("preview-next").addEventListener("click", () =>
      this.gallery.navigate(1),
    );
    get("dialog-save").addEventListener("click", () => {
      get<HTMLDialogElement>("preview-dialog").close();
      get<HTMLButtonElement>("save").click();
    });
    get("full-image").addEventListener("click", () => {
      void this.fullImage();
    });
    get<HTMLDialogElement>("preview-dialog").addEventListener("close", () => {
      this.clearFull();
      actions.stopReview();
      get("preview").prepend(get("preview-frame"));
    });
    get<HTMLDialogElement>("preview-dialog").addEventListener(
      "keydown",
      (event) => {
        if (event.target instanceof HTMLInputElement || this.imageLoading)
          return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          gallery.navigate(event.key === "ArrowLeft" ? -1 : 1);
        }
      },
    );
    this.connect();
    window.addEventListener("pagehide", () => {
      this.closed = true;
      clearTimeout(this.reconnectTimer);
      clearTimeout(this.publishTimer);
      this.port?.disconnect();
      this.clearFull();
    });
  }
  async load() {
    try {
      await this.preferences.load();
    } catch {
      toast("Đang dùng tùy chọn mặc định; chưa đọc được cài đặt.");
    }
    get<HTMLInputElement>("batch-prefix").value = this.preferences.value.prefix;
    get<HTMLInputElement>("batch-start").value = String(
      this.preferences.value.start,
    );
    if (new URL(location.href).searchParams.get("view") === "settings")
      this.settings();
  }
  notify() {
    const state = this.actions.state();
    for (const [id, count] of [
      ["nav-count", state.items.length],
      ["count-all", state.items.length],
      [
        "count-images",
        state.items.filter((item) => item.kind === "image").length,
      ],
      [
        "count-videos",
        state.items.filter((item) => item.kind === "video").length,
      ],
      [
        "count-audio",
        state.items.filter((item) => item.kind === "audio").length,
      ],
      [
        "task-count",
        this.tasks.tasks.filter(
          (task) => !["completed", "cancelled"].includes(task.state),
        ).length,
      ],
    ] as const)
      get(id).textContent = String(count);
    const selected = state.selected;
    get("media-source").textContent = selected
      ? `Telegram Web ${selected.version.toUpperCase()}`
      : "Chưa chọn";
    get("media-eligibility").textContent =
      selected?.eligibility === "allowed"
        ? "Cho phép lưu"
        : selected?.eligibility === "denied"
          ? "Được bảo vệ"
          : "Chưa xác minh";
    get("connection").dataset.state = state.scanning
      ? "scanning"
      : state.connected
        ? "ready"
        : state.state === "failed"
          ? "failed"
          : "idle";
    get("connection-text").textContent = state.scanning
      ? "Đang quét"
      : state.connected
        ? "Đã kết nối"
        : "Chưa kết nối";
    get<HTMLButtonElement>("open-preview").disabled =
      selected?.eligibility !== "allowed" ||
      state.running ||
      state.scanning ||
      this.imageLoading;
    get<HTMLButtonElement>("dialog-save").disabled =
      get<HTMLButtonElement>("save").disabled;
    get<HTMLButtonElement>("queue-cancel").disabled = !state.running;
    get<HTMLButtonElement>("retry-failed").disabled =
      state.running ||
      state.scanning ||
      this.imageLoading ||
      !state.connected ||
      !this.tasks.failedItems().length;
    get<HTMLButtonElement>("clear-history").disabled =
      !this.tasks.history.length;
    get("queue-empty").hidden = !!this.tasks.tasks.length;
    get("history-empty").hidden = !!this.tasks.history.length;
    const checked = this.gallery.checkedItems.length;
    get<HTMLButtonElement>('clear-completed').disabled = state.running || !this.tasks.tasks.some(task => task.state === 'completed');
    get<HTMLButtonElement>('retry-failed').disabled ||= !this.tasks.failedItems().some(item => state.items.some(current => current.id === item.id && current.eligibility === 'allowed'));
    if (checked > 0 && this.previousCount === 0)
      get<HTMLDetailsElement>("naming-options").open = true;
    this.previousCount = checked;
    const preview = get<HTMLDialogElement>("preview-dialog");
    if (
      preview.open &&
      (!state.connected || !selected || selected.eligibility !== "allowed")
    )
      preview.close();
    if (
      preview.open &&
      selected &&
      get("dialog-media-title").dataset.id !== selected.id
    ) {
      this.clearFull();
      this.fillPreview(selected);
    }
    if (!state.connected || this.thumbSource !== state.sourceTab) {
      this.thumbs.clear();
      this.thumbSource = state.sourceTab;
    }
    if (!this.publishTimer && !this.closed)
      this.publishTimer = setTimeout(() => {
        this.publishTimer = undefined;
        this.publish();
      }, 120);
  }
  private installTaskActions() {
    const button = document.createElement('button'); button.id = 'clear-completed'; button.type = 'button'; button.className = 'secondary'; button.textContent = 'Dọn mục hoàn tất'; button.disabled = true;
    get('downloads-view').querySelector('.section-heading .controls')?.append(button);
    button.addEventListener('click', () => {
      if (this.actions.state().running) return;
      void confirmAction('Dọn các mục hoàn tất khỏi lượt tải? Lịch sử phiên và file trên máy được giữ nguyên.').then(yes => {
        if (!yes || this.actions.state().running) return;
        this.tasks.clearCompleted();
        if (!this.tasks.tasks.length) { get<HTMLProgressElement>('progress').value = 0; get<HTMLProgressElement>('progress').max = 1; get('metrics').dataset.bytes = '0'; get('progress-percent').textContent = 'Chưa có tác vụ'; get('active-file').textContent = 'File hoàn tất đã được lưu trên máy.'; get('batch-status').hidden = true; }
        this.notify(); toast('Đã dọn kết quả hoàn tất khỏi lượt tải.');
      });
    });
  }
  private navigate(page: string) {
    for (const name of ["library", "downloads", "history"])
      get(`${name}-view`).hidden = page !== name;
    for (const button of document.querySelectorAll("[data-page]")) {
      if (button.getAttribute("data-page") === page)
        button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
    get("page-title").textContent =
      page === "downloads"
        ? "Lượt tải"
        : page === "history"
          ? "Lịch sử phiên"
          : "Thư viện media";
    if (page === "library") this.gallery.resize();
  }
  private settings() {
    this.fillSettings();
    get<HTMLDialogElement>("settings-dialog").showModal();
  }
  private fillSettings() {
    const value = this.preferences.value;
    for (const key of [
      "theme",
      "density",
      "thumbnail",
      "prefix",
      "start",
    ] as const)
      get<HTMLInputElement | HTMLSelectElement>(`setting-${key}`).value =
        String(value[key]);
    get<HTMLInputElement>("setting-motion").checked = value.motion;
    get("settings-version").textContent =
      `Independent Media Downloader · ${browser.runtime.getManifest().version} · Manifest V3`;
    get("settings-error").hidden = true;
  }
  private async saveSettings() {
    const start = Number(get<HTMLInputElement>("setting-start").value);
    const error = get("settings-error");
    if (!Number.isSafeInteger(start) || start < 1) {
      error.textContent = "Số bắt đầu phải là số nguyên dương.";
      error.hidden = false;
      get("setting-start").focus();
      return;
    }
    try {
      await this.preferences.update({
        theme: get<HTMLSelectElement>("setting-theme").value as
          | "system"
          | "light"
          | "dark",
        density: get<HTMLSelectElement>("setting-density").value as
          | "compact"
          | "comfortable",
        thumbnail: get<HTMLSelectElement>("setting-thumbnail").value as
          | "small"
          | "medium"
          | "large",
        prefix: get<HTMLInputElement>("setting-prefix").value,
        start,
        motion: get<HTMLInputElement>("setting-motion").checked,
      });
      if (!this.actions.state().running) {
        get<HTMLInputElement>("batch-prefix").value =
          this.preferences.value.prefix;
        get<HTMLInputElement>("batch-start").value = String(start);
        this.actions.changed();
      }
      get<HTMLDialogElement>("settings-dialog").close();
      toast("Đã lưu cài đặt trên trình duyệt này.");
    } catch {
      error.textContent =
        "Không lưu được cài đặt. Kiểm tra quyền storage rồi thử lại.";
      error.hidden = false;
    }
  }
  private openPreview() {
    const state = this.actions.state();
    if (
      state.selected?.eligibility !== "allowed" ||
      state.running ||
      this.imageLoading
    )
      return;
    this.actions.stopReview();
    get("dialog-video-host").append(get("preview-frame"));
    this.fillPreview(state.selected);
    if (!get<HTMLDialogElement>("preview-dialog").open)
      get<HTMLDialogElement>("preview-dialog").showModal();
  }
  private fillPreview(item: MediaItem) {
    get("dialog-media-title").textContent = item.name;
    get("dialog-media-title").dataset.id = item.id;
    get("dialog-media-meta").textContent =
      `${item.kind === "image" ? "Ảnh" : item.kind === "video" ? "Video" : "Âm thanh"} · Telegram Web ${item.version.toUpperCase()}`;
    const index = this.gallery.filteredItems.findIndex(
      (value) => value.id === item.id,
    );
    get<HTMLButtonElement>("preview-prev").disabled =
      index < 1 || this.imageLoading;
    get<HTMLButtonElement>("preview-next").disabled =
      index >= this.gallery.filteredItems.length - 1 || this.imageLoading;
    get("full-image").hidden =
      item.kind !== "image" || item.eligibility !== "allowed";
    const message = get("dialog-preview-status");
    message.textContent =
      item.kind === "video"
        ? "Bấm Phát thử để lấy nguồn video."
        : "Ảnh xem trước. Bấm Mở ảnh đầy đủ để tải bản lớn.";
    let play = document.getElementById(
      "dialog-play",
    ) as HTMLButtonElement | null;
    if (!play) {
      play = document.createElement("button");
      play.id = "dialog-play";
      play.className = "secondary";
      play.textContent = "Phát thử video";
      play.addEventListener("click", () =>
        get<HTMLButtonElement>("play-review").click(),
      );
      get<HTMLDialogElement>("preview-dialog")
        .querySelector("footer")
        ?.prepend(play);
    }
    play.hidden = item.kind !== "video";
  }
  private clearFull() {
    this.imageSequence++;
    if (this.imageLoading) this.actions.cancelImage();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = "";
    get<HTMLImageElement>("dialog-image").removeAttribute("src");
    get("dialog-image").hidden = true;
    get("dialog-video-host").hidden = false;
  }
  private async fullImage() {
    const item = this.actions.state().selected;
    if (
      item?.kind !== "image" ||
      this.imageLoading ||
      this.actions.state().running
    )
      return;
    this.clearFull();
    this.imageLoading = true;
    const sequence = this.imageSequence;
    get("dialog-preview-status").textContent = "Đang lấy ảnh đầy đủ…";
    get<HTMLButtonElement>("full-image").disabled = true;
    this.actions.changed();
    try {
      const blob = await this.actions.fullImage(item);
      if (sequence !== this.imageSequence) return;
      this.objectUrl = URL.createObjectURL(blob);
      const image = get<HTMLImageElement>("dialog-image");
      image.src = this.objectUrl;
      image.alt = item.name;
      await image.decode();
      if (sequence !== this.imageSequence) return;
      image.hidden = false;
      get("dialog-video-host").hidden = true;
      get("dialog-preview-status").textContent =
        `${image.naturalWidth} × ${image.naturalHeight} · ${blob.size.toLocaleString()} byte · Ảnh đầy đủ`;
    } catch (error) {
      if (sequence === this.imageSequence)
        get("dialog-preview-status").textContent =
          error instanceof Error ? error.message : "Không lấy được ảnh đầy đủ.";
    } finally {
      this.imageLoading = false;
      get<HTMLButtonElement>("full-image").disabled = false;
      this.actions.changed();
    }
  }
  private connect() {
    if (this.closed) return;
    const port = browser.runtime.connect({ name: UI_PORT });
    this.port = port;
    port.onMessage.addListener((message) => {
      if (isRecord(message) && message.action === "request-thumbnails") {
        void this.publishThumbnails();
        return;
      }
      if (!validUICommand(message)) return;
      const state = this.actions.state();
      if (message.action === "settings") this.settings();
      else if (message.action === "cancel") {
        if (state.running) get<HTMLButtonElement>("cancel").click();
      } else if (!state.running && !state.scanning && !this.imageLoading) {
        if (message.action === "check")
          this.gallery.check(message.id, message.checked);
        else {
          this.gallery.select(message.id);
          this.navigate("library");
        }
      }
    });
    port.onDisconnect.addListener(() => {
      if (this.port === port) this.port = undefined;
      if (!this.closed && this.retryCount++ < 3)
        this.reconnectTimer = setTimeout(
          () => this.connect(),
          500 * this.retryCount,
        );
    });
    this.publish();
  }
  private publish() {
    if (!this.port || this.closed) return;
    const state = this.actions.state();
    const checked = new Set(this.gallery.checkedItems.map((item) => item.id));
    let budget = 0;
    const snapshot: UISnapshot = {
      sourceTab: state.sourceTab,
      ready: state.connected,
      scanning: state.scanning,
      running: state.running,
      status: state.status.slice(0, 600),
      count: state.items.length,
      images: state.items.filter((item) => item.kind === "image").length,
      videos: state.items.filter((item) => item.kind === "video").length,
      selected: checked.size,
      bytes: Number(get("metrics").dataset.bytes || 0),
      total:
        get<HTMLProgressElement>("progress").max > 1
          ? get<HTMLProgressElement>("progress").max
          : 0,
      completed: this.tasks.tasks.filter((task) => task.state === "completed")
        .length,
      jobs: this.tasks.tasks.length,
      items: state.items.slice(0, 12).map((item) => {
        const thumbnail = item.eligibility === 'allowed' ? this.thumbs.get(item.id) : undefined;
        const include =
          thumbnail && budget + thumbnail.dataUrl.length <= 512 * 1024;
        if (include) budget += thumbnail.dataUrl.length;
        return {
          id: item.id,
          name: item.name,
          kind: item.kind,
          allowed: item.eligibility === "allowed",
          checked: checked.has(item.id),
          ...(include ? { thumbnail } : {}),
        };
      }),
    };
    try {
      this.port.postMessage({ action: "publish", snapshot });
    } catch {
      /* Reconnect on port disconnect. */
    }
  }
  private async publishThumbnails() {
    const state = this.actions.state();
    if (!state.connected || state.running) return;
    const source = state.sourceTab;
    await Promise.all(
      state.items
        .slice(0, 12)
        .filter((item) => item.eligibility === "allowed")
        .map(async (item) => {
          const thumbnail = await this.gallery.thumbnail(item);
          if (this.actions.state().sourceTab === source && thumbnail)
            this.thumbs.set(item.id, thumbnail);
        }),
    );
    this.publish();
  }
}
