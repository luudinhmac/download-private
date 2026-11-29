import { browser, type Browser } from 'wxt/browser';
import { UI_PORT, validSnapshot, validUICommand, type UISnapshot } from '../shared/ui-protocol';
import { isRecord } from '../shared/protocol';

/** Metadata-only broker. The manager remains the sole owner of file handles. */
export function installUIRelay() {
  const managers = new Map<number, { port: Browser.runtime.Port; window: number; snapshot: UISnapshot | undefined }>();
  const viewers = new Map<Browser.runtime.Port, { window: number; source: number }>();
  const send = (port: Browser.runtime.Port, data: unknown) => { try { port.postMessage(data); } catch { /* Disconnected client. */ } };
  const notify = () => {
    for (const [viewer, context] of viewers) {
      const match = [...managers.entries()].reverse().find(([, manager]) => manager.window === context.window && manager.snapshot && (!context.source || manager.snapshot.sourceTab === context.source));
      send(viewer, { action: 'snapshot', managerTab: match?.[0] || null, snapshot: match?.[1].snapshot || null });
    }
  };
  browser.runtime.onConnect.addListener(port => {
    if (port.name !== UI_PORT) return;
    const sender = port.sender;
    if (sender?.id !== browser.runtime.id || !sender.url?.startsWith(browser.runtime.getURL('/'))) { port.disconnect(); return; }
    const pathname = new URL(sender.url).pathname;
    if (pathname === '/manager.html' && sender.tab?.id !== undefined) {
      const tab = sender.tab.id; const manager = { port, window: sender.tab.windowId || 0, snapshot: undefined as UISnapshot | undefined };
      managers.set(tab, manager);
      port.onMessage.addListener(message => { if (isRecord(message) && message.action === 'publish' && validSnapshot(message.snapshot)) { manager.snapshot = message.snapshot; notify(); } });
      port.onDisconnect.addListener(() => { if (managers.get(tab) === manager) managers.delete(tab); notify(); });
    } else if (pathname === '/popup.html') {
      port.onMessage.addListener(message => {
        if (!isRecord(message)) return;
        if (message.action === 'subscribe' && Number.isSafeInteger(message.window) && Number.isSafeInteger(message.source)) {
          viewers.set(port, { window: Number(message.window), source: Number(message.source) }); notify();
          const manager = [...managers.values()].reverse().find(item => item.window === message.window && (!message.source || item.snapshot?.sourceTab === message.source));
          if (manager) send(manager.port, { action: 'request-thumbnails' });
        }
        if (message.action === 'command' && Number.isSafeInteger(message.managerTab) && validUICommand(message.command)) {
          const manager = managers.get(Number(message.managerTab)); const context = viewers.get(port);
          if (manager && context && manager.window === context.window && (!context.source || manager.snapshot?.sourceTab === context.source)) send(manager.port, message.command);
        }
      });
      port.onDisconnect.addListener(() => viewers.delete(port));
    } else port.disconnect();
  });
}
