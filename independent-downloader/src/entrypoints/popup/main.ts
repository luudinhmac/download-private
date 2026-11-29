import { browser } from "wxt/browser";
import { PreferenceStore } from "../../ui/preferences";
import { installIcons, icon } from "../../ui/icons";
import { openManager } from "../../manager/open-manager";
import {
  UI_PORT,
  validSnapshot,
  type UISnapshot,
  type UICommand,
} from "../../shared/ui-protocol";
import { isRecord } from "../../shared/protocol";
import "./style.css";

const get = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
installIcons();
const preferences = new PreferenceStore();
void preferences.load().catch(() => {});
let snapshot: UISnapshot | undefined;
let managerTab: number | undefined;
let sourceTab: number | undefined;
let kind = "all";
let port: ReturnType<typeof browser.runtime.connect> | undefined;
const error = (message: string) => {
  get("popup-error").hidden = false;
  get("popup-error").textContent = message;
};
function command(value: UICommand) {
  if (managerTab === undefined) return;
  try {
    port?.postMessage({ action: "command", managerTab, command: value });
  } catch {
    error("Manager đã ngắt kết nối. Mở lại thư viện.");
  }
}
async function open(settings = false) {
  try {
    const id = await openManager(sourceTab, settings, managerTab);
    if (settings && id !== undefined) {
      managerTab = id;
      command({ action: "settings" });
    }
  } catch {
    error("Không mở được thư viện. Kiểm tra quyền extension rồi thử lại.");
  }
}
get("open").addEventListener("click", () => {
  void open();
});
get("popup-manager").addEventListener("click", () => {
  void open();
});
get("popup-settings").addEventListener("click", () => {
  void open(true);
});
get("popup-cancel").addEventListener("click", () =>
  command({ action: "cancel" }),
);
get("popup-search").addEventListener("input", render);
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-filter]",
))
  button.addEventListener("click", () => {
    kind = button.dataset.filter || "all";
    render();
  });
function render() {
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-filter]",
  )) {
    button.disabled = !snapshot;
    button.setAttribute("aria-pressed", String(button.dataset.filter === kind));
  }
  get<HTMLInputElement>("popup-search").disabled = !snapshot;
  for (const [id, value] of [
    ["popup-total", snapshot?.count],
    ["popup-images", snapshot?.images],
    ["popup-videos", snapshot?.videos],
    ["popup-selected", snapshot?.selected],
  ] as const)
    get(id).textContent = value === undefined ? "—" : String(value);
  get("popup-connection").textContent = snapshot
    ? snapshot.scanning
      ? "Đang quét media"
      : snapshot.ready
        ? "Đã kết nối Telegram Web"
        : "Nguồn cần kết nối lại"
    : sourceTab
      ? "Đã tìm thấy tab Telegram"
      : "Chưa phát hiện tab Telegram";
  get("popup-hint").textContent = snapshot?.items.length
    ? `Xem nhanh ${snapshot.items.length}/${snapshot.count} mục · Mở thư viện để xem toàn bộ`
    : "Mở thư viện để kết nối và quét media.";
  get("popup-selection-note").textContent = snapshot?.selected
    ? `Đã chọn ${snapshot.selected} mục · Chọn nơi lưu trong thư viện`
    : "Chọn nơi lưu trong trang thư viện.";
  const query = get<HTMLInputElement>("popup-search")
    .value.trim()
    .toLocaleLowerCase("vi");
  const visible =
    snapshot?.items.filter(
      (item) =>
        (kind === "all" || item.kind === kind) &&
        (!query || item.name.toLocaleLowerCase("vi").includes(query)),
    ) || [];
  get("popup-empty").hidden = !!visible.length;
  get("popup-empty-message").textContent = snapshot
    ? snapshot.items.length
      ? "Không có mục phù hợp trong nhóm xem nhanh."
      : "Quét media trong trang thư viện để bắt đầu."
    : sourceTab
      ? "Mở thư viện để quét tab Telegram đang chọn."
      : "Mở Telegram Web trong cửa sổ này rồi mở thư viện.";
  get("popup-grid").replaceChildren(
    ...visible.map((item) => {
      const cell = document.createElement("li");
      const button = document.createElement("button");
      button.className = "mini-card";
      button.type = "button";
      button.setAttribute("aria-label", `Xem ${item.name} trong thư viện`);
      const frame = document.createElement("span");
      frame.className = "mini-frame";
      if (item.thumbnail) {
        const image = document.createElement("img");
        image.src = item.thumbnail.dataUrl;
        image.alt = "";
        frame.append(image);
      } else frame.append(icon(item.kind));
      const name = document.createElement("span");
      name.className = "mini-name";
      name.textContent = item.name;
      button.append(frame, name);
      button.addEventListener("click", () => {
        command({ action: "select", id: item.id });
        void open();
      });
      cell.append(button);
      const label = document.createElement("label");
      label.className = "mini-check";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = item.checked;
      checkbox.disabled =
        !item.allowed || !!snapshot?.running || !!snapshot?.scanning;
      checkbox.setAttribute("aria-label", `Chọn ${item.name}`);
      checkbox.addEventListener("change", () => {
        checkbox.disabled = true;
        command({ action: "check", id: item.id, checked: checkbox.checked });
      });
      label.append(checkbox);
      cell.append(label);
      return cell;
    }),
  );
  get("popup-task").hidden = !snapshot?.jobs;
  get("popup-task-title").textContent = snapshot?.running
    ? "Đang tải trong manager"
    : "Lượt tải trong phiên";
  get("popup-cancel").hidden = !snapshot?.running;
  const progress = get<HTMLProgressElement>("popup-progress");
  progress.max = snapshot?.total || 1;
  if (snapshot?.total) progress.value = snapshot.bytes;
  else progress.removeAttribute("value");
  get("popup-task-status").textContent = snapshot
    ? `${snapshot.completed}/${snapshot.jobs} file đã lưu · ${snapshot.status}`
    : "";
}
async function initialize() {
  const [active] = await browser.tabs.query({
    active: true,
    currentWindow: true,
  });
  if (active?.url?.startsWith("https://web.telegram.org/"))
    sourceTab = active.id;
  const window = await browser.windows.getCurrent();
  port = browser.runtime.connect({ name: UI_PORT });
  port.onMessage.addListener((message) => {
    if (!isRecord(message) || message.action !== "snapshot") return;
    managerTab = Number.isSafeInteger(message.managerTab)
      ? Number(message.managerTab)
      : undefined;
    snapshot = validSnapshot(message.snapshot) ? message.snapshot : undefined;
    render();
  });
  port.onDisconnect.addListener(() => {
    snapshot = undefined;
    managerTab = undefined;
    render();
    error("Kết nối trạng thái đã đóng. Mở thư viện để kiểm tra tác vụ.");
  });
  port.postMessage({
    action: "subscribe",
    window: window.id || 0,
    source: sourceTab || 0,
  });
  render();
  globalThis.addEventListener("pagehide", () => port?.disconnect(), {
    once: true,
  });
}
void initialize().catch(() => {
  render();
  error("Không đọc được tab nguồn. Có thể mở thư viện để chọn lại.");
});
