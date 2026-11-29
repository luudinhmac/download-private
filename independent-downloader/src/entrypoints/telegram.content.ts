import { browser, type Browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { injectScript } from 'wxt/utils/inject-script';
import { CHUNK_BYTES, PORT_NAME, PROTOCOL, encodeBytes, isRecord, validRequest, type RpcResponse } from '../shared/protocol';
import { isThumbnail } from '../shared/thumbnail';

export default defineContentScript({
  matches: ['https://web.telegram.org/*'],
  runAt: 'document_idle',
  main() {
    let owner: Browser.runtime.Port | undefined;
    let loading: Promise<void> | undefined;
    browser.runtime.onConnect.addListener(port => {
      if (port.name !== PORT_NAME || port.sender?.id !== browser.runtime.id || !port.sender.url?.startsWith(browser.runtime.getURL('/')) || new URL(port.sender.url).pathname !== '/manager.html') {
        port.disconnect(); return;
      }
      if (owner) { port.postMessage({ id: 0, ok: false, error: 'This tab already has a manager connection' }); port.disconnect(); return; }
      owner = port;
      const channel = new MessageChannel();
      let disconnected = false;
      let lastId = 0;
      const actions = new Map<number, string>();
      let playbackId = '';
      loading ??= injectScript('/page-bridge.js').then(() => {});
      const ready = loading.then(() => {
        if (disconnected) return;
        window.postMessage({ protocol: PROTOCOL, action: 'connect' }, location.origin, [channel.port2]);
      });
      channel.port1.onmessage = event => {
        if (disconnected || !isRecord(event.data)) return;
        const response = event.data as unknown as RpcResponse;
        if (!Number.isSafeInteger(response.id) || typeof response.ok !== 'boolean') return;
        const action = actions.get(response.id);
        if (!action) return;
        actions.delete(response.id);
        if (action === 'preview' && response.ok && response.value !== null && !isThumbnail(response.value)) {
          port.postMessage({ id: response.id, ok: false, error: 'Invalid thumbnail response' });
          return;
        }
        if (isRecord(response.value) && response.value.bytes instanceof ArrayBuffer) {
          if (response.value.bytes.byteLength > CHUNK_BYTES) { port.disconnect(); return; }
          const { bytes, ...rest } = response.value;
          response.value = { ...rest, base64: encodeBytes(new Uint8Array(bytes)) };
        }
        port.postMessage(response);
      };
      channel.port1.start();
      port.onMessage.addListener(async request => {
        if (!validRequest(request) || request.id <= lastId) { port.postMessage({ id: isRecord(request) ? request.id : 0, ok: false, error: 'Invalid request' }); return; }
        lastId = request.id;
        if (request.command.action === 'playback-open') playbackId = request.command.playbackId;
        actions.set(request.id, request.command.action);
        try { await ready; if (!disconnected) channel.port1.postMessage(request); }
        catch { if (!disconnected) port.postMessage({ id: request.id, ok: false, error: 'Page bridge could not be loaded' }); }
      });
      port.onDisconnect.addListener(() => {
        disconnected = true;
        actions.clear();
        channel.port1.postMessage({ id: lastId + 1, command: { action: 'cancel' } });
        if (playbackId) channel.port1.postMessage({ id: lastId + 2, command: { action: 'playback-close', playbackId } });
        channel.port1.postMessage({ id: lastId + 3, command: { action: 'history-close' } });
        channel.port1.close();
        owner = undefined;
      });
    });
  },
});
