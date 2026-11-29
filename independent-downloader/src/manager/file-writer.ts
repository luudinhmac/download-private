import type { Writer } from './transfer';

export interface SavePickerHost {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
}

export interface DirectoryPickerHost {
  showDirectoryPicker?: (options: { id: string; mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

/** Acquire directory permission within the original click, before source work. */
export async function openUserDirectory(host: DirectoryPickerHost): Promise<FileSystemDirectoryHandle> {
  if (!host.showDirectoryPicker) throw new Error('Trình duyệt chưa hỗ trợ chọn thư mục. Có thể tải từng file bằng nút Chọn nơi lưu và tải.');
  try { return await host.showDirectoryPicker({ id: 'media-downloads', mode: 'readwrite' }); }
  catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw new PickerDismissedError('Directory selection cancelled', { cause: error });
    throw error;
  }
}

/** Use a numbered suffix when a file or directory already has this name. */
export async function openDirectoryWriter(directory: FileSystemDirectoryHandle, suggestedName: string | ((attempt: number) => string)): Promise<{ name: string; attempt: number; writer: Writer }> {
  const base = typeof suggestedName === 'string' ? suggestedName : '';
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const extension = dot > 0 ? base.slice(dot) : '';
  for (let suffix = 0; suffix < 10_000; suffix++) {
    const name = typeof suggestedName === 'function' ? suggestedName(suffix) : suffix ? `${stem} (${suffix})${extension}` : suggestedName;
    try { await directory.getFileHandle(name); }
    catch (error) {
      if (error instanceof DOMException && error.name === 'TypeMismatchError') continue;
      if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
      const handle = await directory.getFileHandle(name, { create: true });
      const stream = await handle.createWritable();
      return { name, attempt: suffix, writer: { write: data => stream.write(data), close: () => stream.close(), abort: () => stream.abort() } };
    }
  }
  throw new Error('Không tìm được tên file còn trống trong thư mục đã chọn.');
}

/** Must be called synchronously from the Save button's click before source work. */
export async function openUserWriter(host: SavePickerHost, name: string): Promise<Writer> {
  if (!host.showSaveFilePicker) throw new Error('Trình duyệt chưa hỗ trợ chọn file đích cho prototype này.');
  let handle: FileSystemFileHandle;
  try { handle = await host.showSaveFilePicker({ suggestedName: name }); }
  catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw new PickerDismissedError('File selection cancelled', { cause: error });
    throw error;
  }
  const writable = await handle.createWritable();
  return {
    write: data => writable.write(data),
    close: () => writable.close(),
    abort: () => writable.abort(),
  };
}

export function isPickerDismissal(error: unknown): boolean {
  return error instanceof PickerDismissedError;
}

class PickerDismissedError extends Error {}
