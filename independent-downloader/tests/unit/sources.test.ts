import { describe, expect, it } from 'vitest';
import { chooseSourceTab, sourceLabel } from '../../src/manager/sources';

describe('Telegram source tab selection', () => {
  const tabs = [
    { id: 11, title: 'Telegram Web', url: 'https://web.telegram.org/k/', active: true, lastAccessed: 50 },
    { id: 22, title: 'Telegram Web', url: 'https://web.telegram.org/k/#-5430770754', active: false, lastAccessed: 100 },
  ];
  it('keeps the Telegram tab captured by the popup, even when another tab is first', () => {
    expect(chooseSourceTab(tabs, '22')).toBe(22);
  });
  it('ignores a requested tab that is outside the allowed source list', () => {
    expect(chooseSourceTab(tabs, '999')).toBe(11);
  });
  it('uses the most recently accessed source after the manager has become active', () => {
    expect(chooseSourceTab(tabs.map(tab => ({ ...tab, active: false })), null)).toBe(22);
  });
  it('handles an empty tab list', () => {
    expect(chooseSourceTab([], '22')).toBeUndefined();
  });
  it('makes otherwise identical tab titles distinguishable', () => {
    expect(sourceLabel(tabs[0] || {})).toContain('chưa chọn chat');
    expect(sourceLabel(tabs[1] || {})).toContain('#-5430770754');
  });
  it('handles missing URL data without breaking the list', () => {
    expect(sourceLabel({ title: 'Telegram' })).toBe('Telegram');
  });
});
