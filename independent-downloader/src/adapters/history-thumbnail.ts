import { assertCandidateCurrent, type Candidate } from './telegram';
import { downloadMedia, kMessage, messageMedia, photoVariant } from './telegram-media';
import { thumbnailFromBlob } from './thumbnail';

export async function historyThumbnail(candidate: Candidate) {
  assertCandidateCurrent(candidate);
  const selected = messageMedia(await kMessage(candidate.item));
  if (!selected || String(selected.media.id) !== candidate.history?.mediaId) return null;
  const thumb = photoVariant(selected.media, true); if (!thumb) return null;
  const blob = await downloadMedia({ media: selected.media, thumb });
  assertCandidateCurrent(candidate);
  if (!(blob instanceof Blob)) return null;
  const result = await thumbnailFromBlob(blob);
  assertCandidateCurrent(candidate); return result;
}
