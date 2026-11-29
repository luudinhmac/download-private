import { browser } from 'wxt/browser';
import { MediaClient } from '../../manager/client';
import { chooseSourceTab, sourceLabel } from '../../manager/sources';
import { SelectionPreview } from '../../manager/preview';
import { MediaGallery } from '../../manager/gallery';
import { VideoReview } from '../../manager/video-review';
import { batchNaming, numberedFilename, type BatchNaming } from '../../manager/batch-naming';
import { isPickerDismissal, openUserWriter, openUserDirectory, openDirectoryWriter, type SavePickerHost, type DirectoryPickerHost } from '../../manager/file-writer';
import { validateChunk, type Writer } from '../../manager/transfer';
import { isRecord, safeFilename, SourceError, type MediaItem } from '../../shared/protocol';
import { Workspace } from '../../manager/workspace';
import { toast } from '../../ui/dialogs';
import { assertImageBudget } from '../../shared/image-budget';
import './style.css';

function element<T extends HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) throw new Error(`Missing UI element: ${id}`);
  return value as T;
}
const tabs = element<HTMLSelectElement>('tabs');
const scan = element<HTMLButtonElement>('scan');
const scanHistory = element<HTMLButtonElement>('scan-history');
const historyNext = element<HTMLButtonElement>('history-next');
const historyStatus = element('history-status');
const refreshTabs = element<HTMLButtonElement>('refresh-tabs');
const focusSource = element<HTMLButtonElement>('focus-source');
const sourceInfo = element('source');
const save = element<HTMLButtonElement>('save');
const batchSave = element<HTMLButtonElement>('batch-save');
const batchPrefix = element<HTMLInputElement>('batch-prefix');
const batchStart = element<HTMLInputElement>('batch-start');
const batchNamePreview = element('batch-name-preview');
const batchStatus = element('batch-status');
const batchSummary = element('batch-summary');
const batchProgress = element<HTMLProgressElement>('batch-progress');
const batchResults = element('batch-results');
const cancel = element<HTMLButtonElement>('cancel');
const fixtureSave = element<HTMLButtonElement>('fixture-save');
const status = element('status');
const statusPanel = element('status-panel');
const statusHeading = element('status-heading');
const statusIcon = element('status-icon');
const metrics = element('metrics');
const progress = element<HTMLProgressElement>('progress');
const sinkInfo = element('sink');
element('build-version').textContent = `Phiên bản ${browser.runtime.getManifest().version}`;
const preview = new SelectionPreview({
  card: element('preview'), image: element<HTMLImageElement>('preview-image'),
  placeholder: element('preview-placeholder'), message: element('preview-status'),
  title: element('preview-title'), kind: element('preview-kind'),
});
const videoReview = new VideoReview({
  frame: element('preview-frame'), video: element<HTMLVideoElement>('preview-video'),
  play: element<HTMLButtonElement>('play-review'), stop: element<HTMLButtonElement>('stop-review'), status: element('video-review-status'),
});
const gallery = new MediaGallery({
  list: element('media-grid'), scroll: element('gallery-scroll'), empty: element('library-empty'),
  summary: element('library-summary'), search: element<HTMLInputElement>('media-search'),
  filters: Array.from(document.querySelectorAll<HTMLButtonElement>('#media-filters button')),
  selectVisible: element<HTMLButtonElement>('select-visible'), clearSelection: element<HTMLButtonElement>('clear-selection'),
  selectionCount: element('selection-count'),
}, () => { controls(); updatePreview(); });
const fixtureBuild = import.meta.env.MODE === 'fixture';
const url = new URL(location.href);
const sessionId = url.searchParams.get('session') || crypto.randomUUID();
url.searchParams.set('session', sessionId);
history.replaceState(null, '', url);
const journalKey = `stage0.${sessionId}`;
let client: MediaClient | undefined;
let items: MediaItem[] = [];
let running = false;
let scanning = false;
let cancelled = false;
let unloading = false;
let historyActive = false;
let historyHasMore = false;
let sourceReady = false;
let lastJournalAt = 0;
const workspace = new Workspace(gallery, {
  state: () => ({ items, selected: items.find(item => item.id === gallery.selectedId), sourceTab: Number(tabs.value || 0), connected: sourceReady && !!client?.connected, scanning, running, status: status.textContent || '', state: status.dataset.state || 'idle' }),
  changed: () => controls(), stopReview: () => videoReview.stop(), fullImage: readFullImage,
  cancelImage: () => { void client?.request({ action: 'cancel' }).catch(() => {}); },
  retry: failed => {
    const queue = failed.flatMap(item => { const current = items.find(current => current.id === item.id && current.eligibility === 'allowed'); return current ? [current] : []; });
    if (!queue.length) { toast('Nguồn đã thay đổi. Chọn lại các mục cần tải trong thư viện.'); return; }
    void download(false, true, queue);
  },
});

function report(state: string, message: string) {
  const headings: Record<string, string> = {
    failed: 'Có lỗi xảy ra', interrupted: 'Tác vụ bị gián đoạn', empty: 'Chưa tìm thấy media',
    cancelled: 'Đã hủy tác vụ', completed: 'Tải hoàn tất', scanning: 'Đang quét media',
    ready: 'Sẵn sàng tải', resolving: 'Đang chuẩn bị tải', transferring: 'Đang tải file', committing: 'Đang hoàn tất file',
  };
  statusPanel.dataset.state = status.dataset.state = state;
  statusHeading.textContent = headings[state] || 'Thông báo';
  statusIcon.textContent = ['failed', 'interrupted', 'empty'].includes(state) ? '!' : state === 'completed' ? '✓' : 'i';
  status.setAttribute('role', state === 'failed' ? 'alert' : 'status');
  status.setAttribute('aria-live', state === 'failed' ? 'assertive' : 'polite');
  status.textContent = message;
  workspace.notify();
}
async function journal(state: string, bytes: number, total: number) {
  if (unloading) return;
  if (state === 'transferring' && Date.now() - lastJournalAt < 750) return;
  lastJournalAt = Date.now();
  await browser.storage.local.set({ [journalKey]: { state, bytes, total, updatedAt: Date.now() } });
}
function controls() {
  if (tabs.value && url.searchParams.get('sourceTab') !== tabs.value) { url.searchParams.set('sourceTab', tabs.value); history.replaceState(null, '', url); }
  const busy = running || scanning || workspace.imageLoading;
  const selected = items.find(item => item.id === gallery.selectedId);
  videoReview.setDisabled(busy || !client?.connected || selected?.eligibility !== 'allowed');
  tabs.disabled = scan.disabled = scanHistory.disabled = refreshTabs.disabled = busy;
  historyNext.disabled = running || scanning || !client?.connected || !historyActive || !historyHasMore;
  gallery.setDisabled(busy || !client?.connected);
  focusSource.disabled = running || scanning || !tabs.value;
  save.disabled = busy || selected?.eligibility !== 'allowed' || !client?.connected;
  const checked = gallery.checkedItems;
  const checkedCount = checked.length;
  batchPrefix.disabled = running || scanning;
  batchStart.disabled = running || scanning || !batchPrefix.value.trim();
  const validNaming = namingPreview(checked);
  batchSave.disabled = busy || !checkedCount || !client?.connected || !validNaming;
  batchSave.textContent = checkedCount ? `Tải ${checkedCount} mục đã chọn` : 'Tải mục đã chọn';
  fixtureSave.disabled = busy || selected?.eligibility !== 'allowed' || !client?.connected;
  cancel.disabled = !running;
  workspace.notify();
}
function namingPreview(checked: MediaItem[]): boolean {
  if (running) { batchNamePreview.textContent = 'Đang tải theo cách đặt tên đã chọn cho lượt này.'; return true; }
  try {
    const naming = batchNaming(batchPrefix.value, batchStart.value);
    batchNamePreview.dataset.state = 'idle';
    if (!naming) batchNamePreview.textContent = 'Để trống tiền tố: giữ tên gốc của từng file.';
    else {
      const samples = checked.length ? checked.slice(0, 2) : [{ name: 'photo.jpg', kind: 'image' as const }, { name: 'clip.mp4', kind: 'video' as const }];
      batchNamePreview.textContent = `Ví dụ: ${samples.map((item, index) => numberedFilename(item, naming.prefix, naming.start + index)).join(' · ')}. Tên trùng sẽ chuyển sang số tiếp theo.`;
    }
    return true;
  } catch (error) {
    batchNamePreview.dataset.state = 'failed'; batchNamePreview.textContent = error instanceof Error ? error.message : 'Cách đặt tên không hợp lệ.';
    return false;
  }
}
batchPrefix.addEventListener('input', controls);
batchStart.addEventListener('input', controls);

async function loadSourceTabs(requested: string | null) {
  const sources = await browser.tabs.query({ url: 'https://web.telegram.org/*', currentWindow: true });
  const selected = chooseSourceTab(sources, requested);
  tabs.replaceChildren(...sources.filter(tab => tab.id !== undefined).map(tab => new Option(sourceLabel(tab), String(tab.id))));
  if (selected !== undefined) tabs.value = String(selected);
  sourceInfo.textContent = tabs.selectedOptions[0]?.textContent || 'Chưa có tab Telegram trong cửa sổ này.';
}

async function initialize() {
  await workspace.load();
  const previous = (await browser.storage.local.get(journalKey))[journalKey];
  if (isRecord(previous) && ['resolving', 'transferring', 'committing'].includes(String(previous.state))) {
    await journal('interrupted', Number(previous.bytes || 0), Number(previous.total || 0));
    report('interrupted', 'Tác vụ trước đã gián đoạn. Quét lại và bắt đầu tải mới.');
  }
  await loadSourceTabs(url.searchParams.get('sourceTab'));
  if (!tabs.options.length) report('idle', 'Mở Telegram Web A/K trong cửa sổ này, rồi bấm Làm mới danh sách tab.');
  controls();
  if (url.searchParams.get('scan') === '1' && tabs.value) { await scanSelectedTab(); url.searchParams.delete('scan'); history.replaceState(null, '', url); }
}

async function scanSelectedTab(historyMode = false) {
  if (!tabs.value || running || scanning) return;
  scanning = true;
  sourceReady = false;
  videoReview.select(undefined, undefined);
  preview.clear('Đang quét danh sách media…');
  client?.disconnect();
  historyActive = false; historyHasMore = false;
  historyStatus.textContent = historyMode ? 'Đang đọc trang lịch sử đầu tiên…' : 'Chế độ đang hiện: tối đa 200 mục; quét lại thay danh sách.';
  items = []; gallery.clear('Đang quét media trong tab đã chọn…'); controls();
  sourceInfo.textContent = tabs.selectedOptions[0]?.textContent || '';
  report('scanning', historyMode ? 'Đang đọc lịch sử ảnh/video, không cần cuộn Telegram…' : 'Đang quét media trong trang đang mở…');
  try {
    const source: MediaClient = new MediaClient(Number(tabs.value), () => {
      if (client !== source || unloading) return;
      sourceReady = false;
      items = [];
      videoReview.select(undefined, undefined);
      historyActive = false; historyHasMore = false; historyStatus.textContent = 'Tab nguồn đã mất kết nối. Quét lại để bắt đầu phiên mới.';
      preview.clear('Tab Telegram đã mất kết nối. Tải lại tab rồi quét lại.');
      gallery.clear('Tab Telegram đã mất kết nối. Tải lại tab rồi quét lại.');
      if (!running && !scanning) report('failed', 'Tab Telegram đã mất kết nối. Tải lại tab Telegram và quét lại.');
      controls();
    });
    client = source;
    const result = await client.request(historyMode ? { action: 'history', reset: true } : { action: 'scan' });
    const list = historyMode && isRecord(result) ? result.items : result;
    if (!Array.isArray(list) || list.length > 200 || historyMode && (!isRecord(result) || typeof result.hasMore !== 'boolean')) throw new Error('Invalid media list');
    items = list.filter(isMediaItem);
    sourceReady = true;
    historyActive = historyMode;
    historyHasMore = historyMode && isRecord(result) && result.hasMore === true;
    gallery.setItems(items, item => source.request({ action: 'preview', mediaId: item.id }));
    if (historyMode) historyStatus.textContent = `Lịch sử: đã nạp ${items.length} mục${historyHasMore ? ' · Bấm Quét tiếp để lấy ảnh/video cũ hơn.' : ' · Đã đến cuối lịch sử khả dụng.'}`;
    if (items.length) { report('ready', historyMode ? `Đã nạp ${items.length} ảnh/video từ lịch sử. Không cần cuộn tab Telegram.` : `Phát hiện ${items.length} mục. Chọn file cần tải.`); updatePreview(); }
    else {
      preview.clear('Chưa có media để xem trước.');
      report('empty', historyMode ? historyHasMore ? 'Trang này không có media mới. Có thể bấm Quét tiếp.' : 'Không có ảnh/video trong lịch sử khả dụng của chat này.' : 'Không thấy media. Bấm Đến tab Telegram đã chọn, mở đúng chat có ảnh/video, rồi quét lại.');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Quét thất bại';
    report('failed', /disconnect|connection|bridge/i.test(message) ? 'Không kết nối được với tab Telegram. Hãy tải lại tab Telegram sau khi cài hoặc cập nhật extension, rồi bấm Quét media.' : message);
  } finally { scanning = false; }
  controls();
}
scan.addEventListener('click', () => { void scanSelectedTab(); });
scanHistory.addEventListener('click', () => { void scanSelectedTab(true); });
historyNext.addEventListener('click', () => { void scanMore(); });
function isMediaItem(value: unknown): value is MediaItem {
  return isRecord(value) && typeof value.id === 'string' && value.id.length <= 100 && typeof value.name === 'string' && value.name.length <= 160
    && typeof value.messageId === 'string' && value.messageId.length <= 32 && typeof value.peerId === 'string' && value.peerId.length <= 32 && (value.version === 'a' || value.version === 'k')
    && ['allowed', 'denied', 'unknown'].includes(String(value.eligibility))
    && ['video', 'image', 'audio'].includes(String(value.kind));
}
async function scanMore() {
  const source = client;
  if (running || scanning || !source?.connected || !historyActive || !historyHasMore) return;
  scanning = true; videoReview.stop(); controls(); report('scanning', 'Đang lấy trang ảnh/video tiếp theo…');
  try {
    const result = await source.request({ action: 'history', reset: false });
    if (!isRecord(result) || !Array.isArray(result.items) || result.items.length > 200 || typeof result.hasMore !== 'boolean') throw new Error('Invalid history page');
    const page = result.items.filter(isMediaItem);
    const merged = new Map(items.map(item => [item.id, item]));
    const before = merged.size; for (const item of page) merged.set(item.id, item);
    items = [...merged.values()]; historyHasMore = result.hasMore;
    gallery.appendItems(page); updatePreview();
    historyStatus.textContent = `Lịch sử: đã nạp ${items.length} mục${historyHasMore ? ' · Còn trang tiếp theo.' : ' · Đã đến cuối lịch sử khả dụng.'}`;
    report('ready', `Thêm ${items.length - before} mục mới · Tổng ${items.length} mục không trùng.${historyHasMore ? ' Có thể Quét tiếp.' : ' Đã quét hết lịch sử khả dụng.'}`);
  } catch (error) {
    report('failed', error instanceof Error ? error.message : 'Không đọc được trang tiếp theo. Danh sách cũ vẫn được giữ.');
  } finally { scanning = false; controls(); }
}
refreshTabs.addEventListener('click', async () => {
  sourceReady = false;
  historyActive = false; historyHasMore = false; historyStatus.textContent = 'Chưa quét lịch sử.';
  videoReview.select(undefined, undefined);
  const previous = tabs.value;
  preview.clear();
  client?.disconnect(); client = undefined; items = []; gallery.clear();
  try { await loadSourceTabs(previous || null); report('idle', 'Đã cập nhật danh sách tab. Chọn tab và quét media.'); }
  catch (error) { report('failed', error instanceof Error ? error.message : 'Không thể đọc danh sách tab'); }
  controls();
});
focusSource.addEventListener('click', () => {
  if (tabs.value) void browser.tabs.update(Number(tabs.value), { active: true });
});
tabs.addEventListener('change', () => {
  sourceReady = false;
  historyActive = false; historyHasMore = false; historyStatus.textContent = 'Chưa quét lịch sử.';
  videoReview.select(undefined, undefined);
  preview.clear();
  client?.disconnect(); client = undefined; items = []; gallery.clear(); controls();
  sourceInfo.textContent = tabs.selectedOptions[0]?.textContent || '';
});
function updatePreview() {
  const item = items.find(value => value.id === gallery.selectedId);
  const source = client;
  videoReview.select(item, source);
  if (!item || !source?.connected) { preview.clear(); return; }
  if (item.eligibility !== 'allowed') { preview.clear(item.eligibility === 'denied' ? 'Media được bảo vệ. Telegram không cho phép lưu mục này.' : 'Chưa xác minh được quyền lưu media. Tải lại Telegram rồi quét lại.'); element('preview-title').textContent = item.name; controls(); return; }
  void preview.select(item, () => gallery.thumbnail(item)).finally(controls);
}

async function createWriter(name: string, testSink: boolean): Promise<Writer> {
  let handle: FileSystemFileHandle;
  if (testSink && fixtureBuild) {
    const root = await navigator.storage.getDirectory();
    handle = await root.getFileHandle(name, { create: true });
    sinkInfo.textContent = `Fixture OPFS: ${name}`;
    sinkInfo.dataset.file = name;
  } else {
    // Acquire the handle directly inside the user's click, before resolving media.
    const writer = await openUserWriter(window as unknown as SavePickerHost, name);
    sinkInfo.textContent = `File: ${name}`;
    return writer;
  }
  const writable = await handle.createWritable();
  return { write: data => writable.write(data), close: () => writable.close(), abort: () => writable.abort() };
}

async function download(testSink: boolean, batch = false, override?: MediaItem[]) {
  if (running || scanning || workspace.imageLoading || !client?.connected) return;
  const item = items.find(value => value.id === gallery.selectedId);
  const queue = (override || (batch ? gallery.checkedItems : item ? [item] : [])).filter(value => value.eligibility === 'allowed');
  if (!queue.length) return;
  let naming: BatchNaming | null = null;
  try { if (batch) naming = batchNaming(batchPrefix.value, batchStart.value); }
  catch (error) { report('failed', error instanceof Error ? error.message : 'Cách đặt tên không hợp lệ.'); return; }
  let nextNumber = naming?.start || 1;
  videoReview.stop('Đã dừng phát thử để tải file.');
  running = true; cancelled = false; controls();
  workspace.tasks.start(queue); workspace.notify();
  batchStatus.hidden = !batch;
  batchProgress.max = queue.length; batchProgress.value = 0;
  batchSummary.textContent = `Đã lưu 0 / ${queue.length} file`;
  const results = batch ? queue.map(value => {
    const row = document.createElement('li'); row.dataset.state = 'pending'; row.dataset.mediaId = value.id;
    row.textContent = `${value.name} · Chưa tải`; return row;
  }) : [];
  batchResults.replaceChildren(...results);
  let writer: Writer | undefined;
  let staged = 0;
  let total = 0;
  let completed = 0;
  let current = -1;
  let currentName = '';
  const source = client;
  try {
    // Both pickers are invoked from this click before any source resolution.
    const directory = batch ? await openUserDirectory(window as unknown as DirectoryPickerHost) : undefined;
    for (const [index, entry] of queue.entries()) {
      if (cancelled) throw new Error('Cancelled');
      if (!source.connected) throw new Error('Tab Telegram đã mất kết nối. Quét lại trước khi tải tiếp.');
      current = index; staged = 0; total = 0;
      currentName = entry.name;
      workspace.tasks.update(index, { state: 'resolving', startedAt: Date.now() });
      element('active-file').textContent = entry.name; element('progress-percent').textContent = 'Chuẩn bị'; element('transfer-rate').textContent = '';
      let peakChunk = 0;
      metrics.dataset.bytes = '0'; metrics.dataset.peakChunk = '0'; metrics.textContent = 'Đang chuẩn bị nguồn media…';
      progress.max = 1; progress.removeAttribute('value');
      const row = results[index];
      if (row) { row.dataset.state = 'saving'; row.textContent = `${entry.name} · Đang tải`; }
      if (directory) {
        const pattern = naming;
        const target = await openDirectoryWriter(directory, pattern
          ? attempt => numberedFilename(entry, pattern.prefix, nextNumber + attempt)
          : safeFilename(entry.name));
        if (pattern) nextNumber += target.attempt + 1;
        writer = target.writer;
        sinkInfo.textContent = `${directory.name} / ${target.name}`;
        sinkInfo.dataset.file = target.name;
        currentName = target.name;
        workspace.tasks.update(index, { name: currentName }); element('active-file').textContent = currentName;
        if (row) row.textContent = `${target.name} · Đang tải`;
      } else writer = await createWriter(safeFilename(entry.name), testSink);
      if (cancelled) throw new Error('Cancelled');
      await journal('resolving', 0, 0);
      const prefix = batch ? `File ${index + 1}/${queue.length}: ` : '';
      report('resolving', `${prefix}Đang lấy nguồn media…`);
      const opened = await source.request({ action: 'open', mediaId: entry.id });
      if (isRecord(opened) && opened.sourceMode === 'client-blob') sinkInfo.textContent += entry.kind === 'image' ? ' · Ảnh đầy đủ từ client Telegram' : ' · Nguồn dự phòng cho file nhỏ từ Telegram';
      while (true) {
        if (cancelled) throw new Error('Cancelled');
        const raw = await source.request({ action: 'read' });
        if (cancelled) throw new Error('Cancelled');
        const chunk = validateChunk(raw, staged, total || undefined);
        total = chunk.total;
        await writer.write(chunk.bytes);
        if (cancelled) throw new Error('Cancelled');
        staged = chunk.nextOffset;
        peakChunk = Math.max(peakChunk, chunk.bytes.length);
        await source.request({ action: 'ack', offset: staged });
        progress.max = total; progress.value = staged;
        element('progress-percent').textContent = `${Math.round(staged / total * 100)}%`;
        workspace.tasks.update(index, { state: 'transferring', bytes: staged, total });
        const elapsed = (Date.now() - (workspace.tasks.tasks[index]?.startedAt || Date.now())) / 1000;
        if (elapsed > 1 && staged < total) { const speed = staged / elapsed; element('transfer-rate').textContent = `${(speed / 1024).toFixed(0)} KiB/s · Còn khoảng ${Math.ceil((total - staged) / speed)} giây`; }
        metrics.textContent = `${staged.toLocaleString()} / ${total.toLocaleString()} byte · ${chunk.requests} range request · ${chunk.retries} retry · chunk lớn nhất ${peakChunk.toLocaleString()} byte`;
        metrics.dataset.peakChunk = String(peakChunk);
        metrics.dataset.bytes = String(staged);
        await journal('transferring', staged, total);
        report('transferring', `${prefix}Đang tải và ghi file…`);
        if (chunk.done) break;
      }
      if (cancelled) throw new Error('Cancelled');
      report('committing', `${prefix}Đang hoàn tất file…`);
      await journal('committing', staged, total);
      await writer.close(); writer = undefined;
      workspace.tasks.update(index, { state: 'completed', name: currentName, bytes: staged, total });
      element('progress-percent').textContent = 'Đã lưu'; element('transfer-rate').textContent = '';
      await source.request({ action: 'cancel' }).catch(() => {});
      completed++;
      if (row) { row.dataset.state = 'completed'; row.textContent = `${sinkInfo.dataset.file || entry.name} · Đã lưu`; }
      batchProgress.value = completed;
      batchSummary.textContent = `Đã lưu ${completed} / ${queue.length} file`;
      if (batch) gallery.uncheck(entry.id);
    }
    await journal('completed', staged, total).catch(() => {
      sinkInfo.textContent += ' · File đã lưu; không thể cập nhật lịch sử.';
    });
    report('completed', batch ? `Đã lưu ${completed} / ${queue.length} file thành công.` : 'Đã lưu file thành công.');
  } catch (error) {
    await writer?.abort().catch(() => {});
    await source.request({ action: 'cancel' }).catch(() => {});
    const pickerDismissed = isPickerDismissal(error);
    const state = cancelled || pickerDismissed ? 'cancelled' : 'failed';
    const errorText = error instanceof Error ? error.message : 'Không tải được file.';
    const affected = queue[current];
    if (affected && error instanceof SourceError && (error.code === 'denied' || error.code === 'unknown')) { gallery.invalidate(affected.id, error.code); updatePreview(); }
    if (current >= 0) workspace.tasks.update(current, { state, error: state === 'failed' ? errorText : 'Lượt tải đã hủy.' });
    workspace.tasks.cancelQueued();
    element('progress-percent').textContent = state === 'failed' ? 'Lỗi' : 'Đã hủy'; element('transfer-rate').textContent = '';
    const row = results[current];
    if (row && row.dataset.state !== 'completed') {
      row.dataset.state = state; row.textContent = `${currentName} · ${state === 'cancelled' ? 'Đã hủy' : 'Lỗi'}`;
    }
    batchSummary.textContent = `Đã lưu ${completed} / ${queue.length} file · ${state === 'cancelled' ? 'Đã hủy hàng đợi' : 'Đã dừng do lỗi'}`;
    await journal(state, staged, total).catch(() => {});
    const reason = pickerDismissed ? 'Đã hủy chọn nơi lưu. Chưa tải dữ liệu.' : cancelled ? 'Đã hủy. File đang ghi không được hoàn tất.' : error instanceof Error ? error.message : 'Tải thất bại';
    report(state, batch ? `${reason} Đã lưu ${completed}/${queue.length} file; các mục còn lại chưa tải.` : reason);
  } finally { running = false; controls(); }
}

async function readFullImage(item: MediaItem): Promise<Blob> {
  const source = client;
  if (!source?.connected || running || scanning || item.eligibility !== 'allowed') throw new Error('Nguồn ảnh chưa sẵn sàng.');
  let staged = 0; let total = 0; const parts: Uint8Array<ArrayBuffer>[] = [];
  try {
    const opened = await source.request({ action: 'open', mediaId: item.id });
    while (true) {
      const chunk = validateChunk(await source.request({ action: 'read' }), staged, total || undefined);
      total = chunk.total;
      if (total > 16 * 1024 * 1024) throw new Error('Ảnh vượt ngân sách xem trước 16 MiB.');
      parts.push(chunk.bytes); staged = chunk.nextOffset;
      await source.request({ action: 'ack', offset: staged });
      if (chunk.done) break;
    }
    const mime = isRecord(opened) && typeof opened.mimeType === 'string' && opened.mimeType.startsWith('image/') ? opened.mimeType : 'image/jpeg';
    const blob = new Blob(parts, { type: mime }); await assertImageBudget(blob); return blob;
  } finally { await source.request({ action: 'cancel' }).catch(() => {}); }
}

save.addEventListener('click', () => { void download(false); });
batchSave.addEventListener('click', () => { void download(false, true); });
cancel.addEventListener('click', () => {
  cancelled = true;
  void client?.request({ action: 'cancel' }).catch(() => {});
});
if (fixtureBuild) {
  fixtureSave.hidden = false;
  fixtureSave.addEventListener('click', () => { void download(true); });
}
const onUnload = () => { unloading = true; videoReview.stop(); client?.disconnect(); };
window.addEventListener('beforeunload', onUnload);
window.addEventListener('pagehide', onUnload);
void initialize().catch(error => report('failed', error instanceof Error ? error.message : 'Khởi tạo thất bại'));
