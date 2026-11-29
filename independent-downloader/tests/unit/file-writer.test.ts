import { describe, expect, it, vi } from 'vitest';
import { isPickerDismissal, openUserWriter, openUserDirectory, openDirectoryWriter } from '../../src/manager/file-writer';

function writableFixture() {
  const stream = { write: vi.fn(async (_data: Uint8Array) => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
  const createWritable = vi.fn(async () => stream as unknown as FileSystemWritableFileStream);
  const handle = { createWritable } as unknown as FileSystemFileHandle;
  return { stream, handle, createWritable };
}

describe('user-selected file writer', () => {
  it('calls the picker before yielding and preserves its native receiver', async () => {
    const fixture = writableFixture();
    let pickerReceiver: unknown;
    let pickerCalled = false;
    const host = {
      async showSaveFilePicker(options: { suggestedName: string }) {
        pickerCalled = true; pickerReceiver = this;
        expect(options.suggestedName).toBe('video.mp4');
        return fixture.handle;
      },
    };
    const pending = openUserWriter(host, 'video.mp4');
    expect(pickerCalled).toBe(true);
    expect(pickerReceiver).toBe(host);
    await pending;
    expect(fixture.createWritable).toHaveBeenCalledOnce();
  });

  it('does not publish the file until close is requested', async () => {
    const fixture = writableFixture();
    const writer = await openUserWriter({ showSaveFilePicker: async () => fixture.handle }, 'video.mp4');
    const bytes = new Uint8Array([1, 2, 3]);
    await writer.write(bytes);
    expect(fixture.stream.write).toHaveBeenCalledWith(bytes);
    expect(fixture.stream.close).not.toHaveBeenCalled();
    await writer.close();
    expect(fixture.stream.close).toHaveBeenCalledOnce();
  });

  it('exposes abort for temporary-file rollback', async () => {
    const fixture = writableFixture();
    const writer = await openUserWriter({ showSaveFilePicker: async () => fixture.handle }, 'video.mp4');
    await writer.abort();
    expect(fixture.stream.abort).toHaveBeenCalledOnce();
    expect(fixture.stream.close).not.toHaveBeenCalled();
  });

  it('distinguishes picker dismissal from downstream writable abort errors', async () => {
    const error = await openUserWriter({ showSaveFilePicker: async () => { throw new DOMException('dismissed', 'AbortError'); } }, 'video.mp4').catch(value => value);
    expect(isPickerDismissal(error)).toBe(true);
    const fixture = writableFixture();
    fixture.createWritable.mockRejectedValueOnce(new DOMException('disk operation aborted', 'AbortError'));
    const writeError = await openUserWriter({ showSaveFilePicker: async () => fixture.handle }, 'video.mp4').catch(value => value);
    expect(isPickerDismissal(writeError)).toBe(false);
  });

  it('reports unsupported pickers without trying to create a file', async () => {
    await expect(openUserWriter({}, 'video.mp4')).rejects.toThrow('chưa hỗ trợ');
  });

  it.each(['NotAllowedError', 'SecurityError'])('preserves picker %s errors', async name => {
    const error = new DOMException('Permission denied', name);
    await expect(openUserWriter({ showSaveFilePicker: async () => { throw error; } }, 'video.mp4')).rejects.toBe(error);
    expect(isPickerDismissal(error)).toBe(false);
  });

  it('preserves disk-full errors so a caller can abort without reporting completion', async () => {
    const fixture = writableFixture();
    const full = new DOMException('Disk full', 'QuotaExceededError');
    fixture.stream.write.mockRejectedValueOnce(full);
    const writer = await openUserWriter({ showSaveFilePicker: async () => fixture.handle }, 'video.mp4');
    await expect(writer.write(new Uint8Array([1]))).rejects.toBe(full);
    expect(fixture.stream.close).not.toHaveBeenCalled();
  });
});

describe('batch directory writer', () => {
  it('opens the directory picker before yielding with the native receiver and write mode', async () => {
    const directory = {} as FileSystemDirectoryHandle;
    let called = false; let receiver: unknown;
    const host = { async showDirectoryPicker(options: { id: string; mode: 'readwrite' }) {
      called = true; receiver = this; expect(options.mode).toBe('readwrite'); return directory;
    } };
    const pending = openUserDirectory(host);
    expect(called).toBe(true); expect(receiver).toBe(host);
    expect(await pending).toBe(directory);
  });
  it('marks only directory picker dismissal as cancellation', async () => {
    const dismissed = await openUserDirectory({ showDirectoryPicker: async () => { throw new DOMException('dismissed', 'AbortError'); } }).catch(error => error);
    expect(isPickerDismissal(dismissed)).toBe(true);
    const denied = new DOMException('denied', 'NotAllowedError');
    await expect(openUserDirectory({ showDirectoryPicker: async () => { throw denied; } })).rejects.toBe(denied);
    await expect(openUserDirectory({})).rejects.toThrow('chưa hỗ trợ');
  });
  it('skips existing files and directories and preserves the extension', async () => {
    const fixture = writableFixture();
    const getFileHandle = vi.fn(async (name: string, options?: { create?: boolean }) => {
      if (options?.create) return fixture.handle;
      if (name === 'clip.mp4') return fixture.handle;
      if (name === 'clip (1).mp4') throw new DOMException('directory', 'TypeMismatchError');
      throw new DOMException('missing', 'NotFoundError');
    });
    const target = await openDirectoryWriter({ getFileHandle } as unknown as FileSystemDirectoryHandle, 'clip.mp4');
    expect(target.name).toBe('clip (2).mp4');
    expect(getFileHandle).toHaveBeenLastCalledWith('clip (2).mp4', { create: true });
    await target.writer.write(new Uint8Array([1]));
    expect(fixture.stream.close).not.toHaveBeenCalled();
    await target.writer.abort(); expect(fixture.stream.abort).toHaveBeenCalledOnce();
  });
  it('does not treat permission failures as vacant names', async () => {
    const denied = new DOMException('denied', 'NotAllowedError');
    const getFileHandle = vi.fn(async () => { throw denied; });
    await expect(openDirectoryWriter({ getFileHandle } as unknown as FileSystemDirectoryHandle, 'file.jpg')).rejects.toBe(denied);
    expect(getFileHandle).toHaveBeenCalledOnce();
  });
  it('preserves writable creation failures without marking them as picker cancellation', async () => {
    const fixture = writableFixture();
    const aborted = new DOMException('creation aborted', 'AbortError');
    fixture.createWritable.mockRejectedValueOnce(aborted);
    const directory = { async getFileHandle(_name: string, options?: { create?: boolean }) {
      if (!options?.create) throw new DOMException('missing', 'NotFoundError');
      return fixture.handle;
    } } as unknown as FileSystemDirectoryHandle;
    const error = await openDirectoryWriter(directory, 'file.jpg').catch(error => error);
    expect(error).toBe(aborted); expect(isPickerDismissal(error)).toBe(false);
  });
});
