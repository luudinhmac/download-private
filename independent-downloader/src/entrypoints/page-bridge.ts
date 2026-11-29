import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { assertCandidateCurrent, resolveCandidate, scanMedia, type Candidate } from '../adapters/telegram';
import { RangeReader } from '../core/range-reader';
import { BlobReader } from '../core/blob-reader';
import { captureThumbnail } from '../adapters/thumbnail';
import { PlaybackReader } from '../core/playback-reader';
import { HistoryScanner } from '../adapters/history';
import { historyThumbnail } from '../adapters/history-thumbnail';
import { assertEligible, eligibility } from '../adapters/eligibility';
import { PROTOCOL, isRecord, validRequest, SourceError, type RpcResponse } from '../shared/protocol';

export default defineUnlistedScript(() => {
  const key = '__independentMediaBridgeV1';
  const global = window as unknown as Record<string, unknown>;
  if (global[key]) return;
  global[key] = true;
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || !isRecord(event.data) || event.data.protocol !== PROTOCOL || event.data.action !== 'connect') return;
    const port = event.ports[0];
    if (!port) return;
    let candidates = new Map<string, Candidate>();
    let reader: RangeReader | BlobReader | undefined;
    let selected: Candidate | undefined;
    let busy = false;
    let lastId = 0;
    let generation = 0;
    let playback: PlaybackReader | undefined;
    let playbackId = '';
    let playbackCandidate: Candidate | undefined;
    let history: HistoryScanner | undefined;
    const closePlayback = () => { playback?.close(); playback = undefined; playbackId = ''; playbackCandidate = undefined; };
    port.onmessage = async message => {
      const request: unknown = message.data;
      if (!validRequest(request) || request.id <= lastId) return;
      lastId = request.id;
      const playbackCommand = request.command.action.startsWith('playback-');
      if (busy && !playbackCommand && !['cancel', 'preview'].includes(request.command.action)) {
        port.postMessage({ id: request.id, ok: false, error: 'Another operation is running' });
        return;
      }
      const reply: RpcResponse = { id: request.id, ok: true };
      const transfer: Transferable[] = [];
      const ownsBusy = !playbackCommand && !['cancel', 'preview'].includes(request.command.action);
      if (ownsBusy) busy = true;
      try {
        switch (request.command.action) {
          case 'history': {
            closePlayback(); generation++; reader?.cancel(); reader = undefined; selected = undefined;
            if (request.command.reset) {
              history?.close(); history = undefined; history = new HistoryScanner(); candidates.clear();
            }
            if (!history) throw new Error('Bấm Quét lịch sử trước khi Quét tiếp.');
            const page = await history.next();
            for (const candidate of page.candidates) candidates.set(candidate.item.id, candidate);
            reply.value = { items: page.candidates.map(candidate => candidate.item), hasMore: page.hasMore };
            break;
          }
          case 'history-close': history?.close(); history = undefined; reply.value = null; break;
          case 'playback-open': {
            closePlayback();
            const id = request.command.playbackId; playbackId = id;
            const candidate = candidates.get(request.command.mediaId);
            if (candidate?.item.kind !== 'video') throw new Error('Chọn video hợp lệ rồi quét lại.');
            await assertEligible(candidate); assertCandidateCurrent(candidate);
            const source = await resolveCandidate(candidate, true);
            if (playbackId !== id) throw new Error('Video review closed');
            const session = new PlaybackReader(source, () => assertCandidateCurrent(candidate), () => assertEligible(candidate));
            playback = session;
            playbackCandidate = candidate;
            reply.value = await session.initialize();
            await assertEligible(candidate);
            if (playback !== session) throw new Error('Video review closed');
            break;
          }
          case 'playback-read': {
            if (!playback || !playbackCandidate || playbackId !== request.command.playbackId) throw new Error('Video review closed');
            const active = playback; const candidate = playbackCandidate;
            await assertEligible(candidate);
            if (playback !== active || playbackCandidate !== candidate) throw new Error('Video review closed');
            const chunk = await active.read(request.command.requestId, request.command.offset, request.command.length);
            await assertEligible(candidate);
            if (playback !== active || playbackCandidate !== candidate) throw new Error('Video review closed');
            reply.value = { ...chunk, bytes: chunk.bytes.buffer }; transfer.push(chunk.bytes.buffer);
            break;
          }
          case 'playback-abort':
            if (playbackId === request.command.playbackId) playback?.abort(request.command.requestId);
            reply.value = null; break;
          case 'playback-close':
            if (playbackId === request.command.playbackId) closePlayback();
            reply.value = null; break;
          case 'preview': {
            const candidate = candidates.get(request.command.mediaId);
            if (!candidate) throw new Error('Selected media is no longer available; scan again');
            await assertEligible(candidate); assertCandidateCurrent(candidate);
            const value = candidate.history ? await historyThumbnail(candidate) : captureThumbnail(candidate);
            await assertEligible(candidate); assertCandidateCurrent(candidate); reply.value = value;
            break;
          }
          case 'scan': {
            history?.close(); history = undefined;
            closePlayback();
            generation++;
            reader?.cancel(); reader = undefined; selected = undefined;
            const list = scanMedia();
            for (let index = 0; index < list.length; index += 4) await Promise.all(list.slice(index, index + 4).map(async candidate => { candidate.item.eligibility = await eligibility(candidate); assertCandidateCurrent(candidate); }));
            candidates = new Map(list.map(candidate => [candidate.item.id, candidate]));
            reply.value = list.map(candidate => candidate.item);
            break;
          }
          case 'open': {
            const ownGeneration = ++generation;
            reader?.cancel(); reader = undefined; selected = undefined;
            const candidate = candidates.get(request.command.mediaId);
            if (!candidate) throw new Error('Scan and select an available media item');
            await assertEligible(candidate); assertCandidateCurrent(candidate);
            const source = await resolveCandidate(candidate);
            if (ownGeneration !== generation) throw new Error('Source operation was cancelled');
            assertCandidateCurrent(candidate);
            selected = candidate;
            reader = source instanceof Blob ? new BlobReader(source) : new RangeReader(source, candidate.item.kind, async (input, init) => { await assertEligible(candidate); assertCandidateCurrent(candidate); return fetch(input, init); });
            reply.value = { name: candidate.item.name, sourceMode: source instanceof Blob ? 'client-blob' : 'range', mimeType: source instanceof Blob ? source.type : '' };
            break;
          }
          case 'read': {
            if (!reader || !selected) throw new Error('Source context changed or is not open');
            const activeReader = reader;
            const activeCandidate = selected;
            await assertEligible(activeCandidate);
            assertCandidateCurrent(activeCandidate);
            const chunk = await activeReader.read();
            if (reader !== activeReader || selected !== activeCandidate) throw new Error('Source operation was cancelled');
            assertCandidateCurrent(activeCandidate);
            await assertEligible(activeCandidate);
            const bytes = chunk.bytes.buffer;
            reply.value = { ...chunk, bytes, metrics: { ...activeReader.metrics } };
            transfer.push(bytes);
            break;
          }
          case 'ack':
            if (!reader || !selected) throw new Error('No active source');
            await assertEligible(selected);
            assertCandidateCurrent(selected);
            reader.ack(request.command.offset);
            reply.value = null;
            break;
          case 'cancel': generation++; reader?.cancel(); reader = undefined; selected = undefined; reply.value = null; break;
        }
      } catch (error) {
        reply.ok = false;
        reply.error = error instanceof Error ? error.message : 'Media operation failed';
        if (error instanceof SourceError) reply.errorCode = error.code;
      } finally { if (ownsBusy) busy = false; }
      port.postMessage(reply, transfer);
    };
    port.start();
  });
});
