import type { MediaItem } from "../shared/protocol";
import {
  filterMedia,
  selectedVisibleId,
  type MediaFilter,
} from "./gallery-model";
import { ThumbnailQueue } from "./thumbnail-queue";
import { icon } from "../ui/icons";

interface GalleryElements {
  list: HTMLElement;
  scroll: HTMLElement;
  empty: HTMLElement;
  summary: HTMLElement;
  search: HTMLInputElement;
  filters: HTMLButtonElement[];
  selectVisible: HTMLButtonElement;
  clearSelection: HTMLButtonElement;
  selectionCount: HTMLElement;
}
export class MediaGallery {
  private readonly ui: GalleryElements;
  private readonly onSelect: () => void;
  private readonly thumbnails = new ThumbnailQueue();
  private readonly observer: IntersectionObserver;
  private items: MediaItem[] = [];
  private visible: MediaItem[] = [];
  private selected = "";
  private filter: MediaFilter = "all";
  private disabled = false;
  private renderEpoch = 0;
  private readonly cards = new Map<string, HTMLButtonElement>();
  private readonly pendingCards = new WeakMap<Element, () => void>();
  private readonly checked = new Set<string>();
  private readonly checkboxes = new Map<string, HTMLInputElement>();
  private view: "grid" | "list" = "grid";
  private sort = "scan";
  private frame = 0;
  private windowKey = "";
  private columns = 1;
  private rowHeight = 180;

  constructor(ui: GalleryElements, onSelect: () => void) {
    this.ui = ui;
    this.onSelect = onSelect;
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            this.observer.unobserve(entry.target);
            this.pendingCards.get(entry.target)?.();
          }
      },
      { root: ui.scroll, rootMargin: "180px" },
    );
    ui.search.addEventListener("input", () => {
      ui.scroll.scrollTop = 0;
      this.refresh();
      this.onSelect();
    });
    for (const button of ui.filters)
      button.addEventListener("click", () => {
        const kind = button.dataset.kind;
        if (
          kind !== "all" &&
          kind !== "image" &&
          kind !== "video" &&
          kind !== "audio"
        )
          return;
        this.filter = kind;
        ui.scroll.scrollTop = 0;
        this.refresh();
        this.onSelect();
      });
    ui.selectVisible.addEventListener("click", () => {
      for (const item of this.visible)
        if (item.eligibility === "allowed") this.checked.add(item.id);
      this.syncChecks();
      this.onSelect();
    });
    ui.clearSelection.addEventListener("click", () => {
      this.checked.clear();
      this.syncChecks();
      this.onSelect();
    });
    ui.scroll.addEventListener(
      "scroll",
      () => {
        if (!this.frame)
          this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            this.renderWindow();
          });
      },
      { passive: true },
    );
    new ResizeObserver(() => this.renderWindow(true)).observe(ui.scroll);
    ui.list.addEventListener("keydown", (event) => this.keydown(event));
  }
  get selectedId(): string {
    return this.selected;
  }
  get checkedItems(): MediaItem[] {
    return this.items.filter((item) => this.checked.has(item.id));
  }
  get filteredItems(): MediaItem[] {
    return this.visible;
  }
  get allItems(): MediaItem[] {
    return this.items;
  }
  uncheck(id: string) {
    this.checked.delete(id);
    this.syncChecks();
  }
  check(id: string, checked: boolean) {
    if (
      this.items.some(
        (item) => item.id === id && item.eligibility === "allowed",
      )
    ) {
      if (checked) this.checked.add(id);
      else this.checked.delete(id);
      this.syncChecks();
      this.onSelect();
    }
  }
  select(id: string) {
    if (this.visible.some((item) => item.id === id)) {
      this.selected = id;
      this.syncChecks();
      this.onSelect();
    }
  }
  navigate(delta: number) {
    const index = this.visible.findIndex((item) => item.id === this.selected);
    const next = this.visible[index + delta];
    if (next) this.select(next.id);
  }
  setView(view: "grid" | "list") {
    this.view = view;
    this.ui.list.dataset.view = view;
    this.ui.scroll.scrollTop = 0;
    this.renderWindow(true);
  }
  setSort(sort: string) {
    this.sort = sort;
    this.refresh();
    this.onSelect();
  }
  resize() {
    this.renderWindow(true);
  }
  clearCache() {
    this.thumbnails.clear();
    this.renderWindow(true);
  }
  invalidate(id: string, eligibility: "denied" | "unknown") {
    const item = this.items.find((item) => item.id === id);
    if (item) {
      item.eligibility = eligibility;
      this.checked.delete(id);
      this.refresh();
    }
  }
  setItems(items: MediaItem[], loader: (item: MediaItem) => Promise<unknown>) {
    this.items = items;
    this.checked.clear();
    this.filter = "all";
    this.ui.search.value = "";
    this.ui.scroll.scrollTop = 0;
    this.selected = items[0]?.id || "";
    this.thumbnails.configure(loader);
    this.refresh();
  }
  appendItems(items: MediaItem[]) {
    const merged = new Map(this.items.map((item) => [item.id, item]));
    for (const item of items) merged.set(item.id, item);
    this.items = [...merged.values()];
    this.refresh();
  }
  clear(message = "Chọn nguồn Telegram rồi quét media để bắt đầu.") {
    this.items = [];
    this.checked.clear();
    this.selected = "";
    this.thumbnails.configure(async () => null);
    this.refresh();
    this.ui.empty.textContent = message;
  }
  thumbnail(item: MediaItem) {
    return this.thumbnails.request(item, true);
  }
  cachedThumbnail(item: MediaItem) {
    return this.thumbnails.cached(item.id);
  }
  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    this.ui.search.disabled = disabled;
    for (const button of this.ui.filters) button.disabled = disabled;
    for (const card of this.cards.values()) card.disabled = disabled;
    for (const [id, checkbox] of this.checkboxes)
      checkbox.disabled =
        disabled ||
        this.items.find((item) => item.id === id)?.eligibility !== "allowed";
    this.ui.selectVisible.disabled =
      disabled || !this.visible.some((item) => item.eligibility === "allowed");
    this.ui.clearSelection.disabled = disabled || !this.checked.size;
  }
  private syncChecks() {
    for (const [id, checkbox] of this.checkboxes)
      checkbox.checked = this.checked.has(id);
    for (const [id, card] of this.cards)
      card.setAttribute("aria-pressed", String(id === this.selected));
    this.ui.selectionCount.textContent = `Đã chọn ${this.checked.size} mục`;
    this.setDisabled(this.disabled);
  }
  private refresh() {
    this.visible = filterMedia(this.items, this.filter, this.ui.search.value);
    if (this.sort === "name")
      this.visible.sort((a, b) =>
        a.name.localeCompare(b.name, "vi", { numeric: true }),
      );
    if (this.sort === "reverse") this.visible.reverse();
    this.selected = selectedVisibleId(this.visible, this.selected);
    this.ui.summary.textContent = `${this.visible.length} / ${this.items.length} mục`;
    this.ui.scroll.dataset.total = String(this.visible.length);
    this.ui.empty.hidden = !!this.visible.length;
    this.ui.empty.textContent = this.items.length
      ? "Không có kết quả. Thử từ khóa hoặc bộ lọc khác."
      : "Thư viện đang trống. Chọn tab Telegram rồi quét media.";
    for (const filter of this.ui.filters)
      filter.setAttribute(
        "aria-pressed",
        String(filter.dataset.kind === this.filter),
      );
    this.renderWindow(true);
  }
  private renderWindow(force = false) {
    const width = this.ui.list.clientWidth || this.ui.scroll.clientWidth || 640;
    const minimum =
      Number.parseFloat(
        getComputedStyle(this.ui.list).getPropertyValue("--card-min"),
      ) || 160;
    this.columns =
      this.view === "list"
        ? 1
        : Math.max(1, Math.floor((width + 12) / (minimum + 12)));
    const columnWidth = (width - 12 * (this.columns - 1)) / this.columns;
    this.rowHeight =
      this.view === "list" ? 72 : Math.ceil(columnWidth * 0.75 + 43);
    const virtual = this.visible.length > 250;
    const startRow = virtual
      ? Math.max(
          0,
          Math.floor(this.ui.scroll.scrollTop / (this.rowHeight + 12)) - 2,
        )
      : 0;
    const start = startRow * this.columns;
    const end = virtual
      ? Math.min(
          this.visible.length,
          start +
            (Math.ceil(
              (this.ui.scroll.clientHeight || 500) / (this.rowHeight + 12),
            ) +
              5) *
              this.columns,
        )
      : this.visible.length;
    const key = `${start}:${end}:${width}:${this.view}:${this.selected}`;
    if (!force && key === this.windowKey) return;
    this.windowKey = key;
    const focused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset.id
        : undefined;
    const focusedCheckbox = document.activeElement instanceof HTMLInputElement;
    const epoch = ++this.renderEpoch;
    this.observer.disconnect();
    this.cards.clear();
    this.checkboxes.clear();
    const rows = Math.ceil(this.visible.length / this.columns);
    this.ui.list.style.gridTemplateColumns = `repeat(${this.columns},minmax(0,1fr))`;
    this.ui.list.style.setProperty("--row-height", `${this.rowHeight}px`);
    this.ui.list.style.paddingTop = virtual
      ? `${startRow * (this.rowHeight + 12)}px`
      : "0px";
    this.ui.list.style.paddingBottom = virtual
      ? `${Math.max(0, rows - Math.ceil(end / this.columns)) * (this.rowHeight + 12)}px`
      : "0px";
    this.ui.list.dataset.virtual = String(virtual);
    const fragment = document.createDocumentFragment();
    const indices = Array.from(
      { length: Math.max(0, end - start) },
      (_, index) => index + start,
    );
    const focusIndex = focused
      ? this.visible.findIndex((item) => item.id === focused)
      : -1;
    if (virtual && focusIndex >= 0 && !indices.includes(focusIndex))
      indices.push(focusIndex);
    this.thumbnails.retainQueued(
      new Set([
        ...indices.map((index) => this.visible[index]?.id || ""),
        this.selected,
      ]),
    );
    for (const index of indices) {
      const item = this.visible[index];
      if (!item) continue;
      const cell = document.createElement("li");
      cell.setAttribute("aria-posinset", String(index + 1));
      cell.setAttribute("aria-setsize", String(this.visible.length));
      if (index < start || index >= end) {
        cell.style.position = "absolute";
        cell.style.top = `${Math.floor(index / this.columns) * (this.rowHeight + 12)}px`;
        cell.style.left = `${(index % this.columns) * (columnWidth + 12)}px`;
        cell.style.width = `${columnWidth}px`;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "media-card";
      button.dataset.id = item.id;
      button.dataset.kind = item.kind;
      button.dataset.messageId = item.messageId;
      button.dataset.eligibility = item.eligibility || "unknown";
      button.disabled = this.disabled;
      button.title = item.name;
      const label =
        item.kind === "video"
          ? "Video"
          : item.kind === "image"
            ? "Ảnh"
            : "Âm thanh";
      button.setAttribute("aria-label", `${label}: ${item.name}`);
      button.setAttribute("aria-pressed", String(item.id === this.selected));
      const frame = document.createElement("div");
      frame.className = "card-frame";
      const image = document.createElement("img");
      image.alt = "";
      image.hidden = true;
      image.loading = "lazy";
      const placeholder = document.createElement("span");
      placeholder.className = "card-placeholder";
      placeholder.append(icon(item.kind));
      const badge = document.createElement("span");
      badge.className = "card-badge";
      badge.textContent =
        item.eligibility === "allowed"
          ? label
          : item.eligibility === "denied"
            ? "Được bảo vệ"
            : "Chưa xác minh";
      frame.append(image, placeholder, badge);
      const name = document.createElement("span");
      name.className = "card-name";
      name.textContent = item.name;
      button.append(frame, name);
      cell.append(button);
      fragment.append(cell);
      const wrapper = document.createElement("label");
      wrapper.className = "check-target";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "media-checkbox";
      checkbox.dataset.messageId = item.messageId;
      checkbox.dataset.id = item.id;
      checkbox.setAttribute("aria-label", `Chọn để tải: ${item.name}`);
      wrapper.append(checkbox);
      cell.append(wrapper);
      this.checkboxes.set(item.id, checkbox);
      checkbox.addEventListener("change", () => {
        if (this.disabled || item.eligibility !== "allowed") return;
        if (checkbox.checked) {
          this.checked.add(item.id);
          this.selected = item.id;
        } else this.checked.delete(item.id);
        this.syncChecks();
        this.onSelect();
      });
      button.addEventListener("click", () => {
        if (!this.disabled) this.select(item.id);
      });
      button.addEventListener("dblclick", () =>
        button.dispatchEvent(
          new CustomEvent("media-preview", { bubbles: true }),
        ),
      );
      this.cards.set(item.id, button);
      this.pendingCards.set(button, () => {
        if (item.kind === "audio" || item.eligibility !== "allowed") return;
        button.dataset.thumbnail = "loading";
        void this.thumbnails.request(item).then((thumbnail) => {
          if (epoch !== this.renderEpoch || !button.isConnected) return;
          if (thumbnail) {
            image.src = thumbnail.dataUrl;
            image.hidden = false;
            placeholder.hidden = true;
            button.dataset.thumbnail = "ready";
          } else button.dataset.thumbnail = "unavailable";
        });
      });
    }
    this.ui.list.replaceChildren(fragment);
    for (const card of this.cards.values()) this.observer.observe(card);
    this.syncChecks();
    if (focused)
      (focusedCheckbox ? this.checkboxes : this.cards)
        .get(focused)
        ?.focus({ preventScroll: true });
  }
  private keydown(event: KeyboardEvent) {
    if (this.disabled || !(event.target instanceof HTMLElement)) return;
    const target = event.target;
    const index = this.visible.findIndex(
      (item) => item.id === target.dataset.id,
    );
    if (index < 0) return;
    if (event.key === " " && !target.matches("input")) {
      event.preventDefault();
      const item = this.visible[index];
      if (item) this.check(item.id, !this.checked.has(item.id));
      return;
    }
    if (event.key === "Enter" && !event.target.matches("input")) {
      event.preventDefault();
      this.select(this.visible[index]?.id || "");
      this.ui.list.dispatchEvent(
        new CustomEvent("media-preview", { bubbles: true }),
      );
      return;
    }
    const moves: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: this.columns,
      ArrowUp: -this.columns,
      Home: -index,
      End: this.visible.length - index - 1,
    };
    const move = moves[event.key];
    if (move === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(this.visible.length - 1, index + move));
    const item = this.visible[next];
    if (!item) return;
    this.selected = item.id;
    this.ui.scroll.scrollTop =
      Math.floor(next / this.columns) * (this.rowHeight + 12);
    this.renderWindow(true);
    this.cards.get(item.id)?.focus({ preventScroll: true });
    this.onSelect();
  }
}
