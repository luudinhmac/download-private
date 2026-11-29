import { describe, expect, it } from 'vitest';
import { batchNaming, numberedFilename } from '../../src/manager/batch-naming';

describe('optional sequential batch names', () => {
  it('keeps original mode for empty or whitespace prefixes regardless of an unused start field', () => {
    expect(batchNaming('', '')).toBeNull(); expect(batchNaming('   ', '-1')).toBeNull();
  });
  it('keeps the original extension for mixed media and pads without truncating larger numbers', () => {
    expect(numberedFilename({ name: 'photo.JPG', kind: 'image' }, 'image', 1)).toBe('image-001.JPG');
    expect(numberedFilename({ name: 'clip.webm', kind: 'video' }, 'image', 2)).toBe('image-002.webm');
    expect(numberedFilename({ name: 'file', kind: 'audio' }, 'recording', 1000)).toBe('recording-1000.mp3');
  });
  it('accepts a custom starting number and an existing prefix separator', () => {
    const naming = batchNaming('  kỳ-nghỉ-  ', '42');
    expect(naming).toEqual({ prefix: 'kỳ-nghỉ-', start: 42 });
    expect(numberedFilename({ name: 'a.jpg', kind: 'image' }, naming?.prefix || '', 42)).toBe('kỳ-nghỉ-042.jpg');
  });
  it('removes path separators and bounds prefix length so the extension remains intact', () => {
    const naming = batchNaming('../photos/CON:test', '1');
    expect(naming?.prefix).not.toMatch(/[/\\:]/);
    const long = batchNaming('a'.repeat(300), '1');
    const name = numberedFilename({ name: 'sample.jpeg', kind: 'image' }, long?.prefix || '', 1);
    expect(name.length).toBeLessThanOrEqual(160); expect(name).toMatch(/-001\.jpeg$/);
  });
  it.each(['', '0', '-1', '1.5', 'abc', '9007199254740992'])('rejects an invalid start before file allocation: %s', start => {
    expect(() => batchNaming('image', start)).toThrow('Số bắt đầu');
  });
  it('rejects counter overflow rather than generating duplicate rounded names', () => {
    expect(() => numberedFilename({ name: 'a.jpg', kind: 'image' }, 'image', Number.MAX_SAFE_INTEGER + 1)).toThrow('vượt giới hạn');
  });
});
