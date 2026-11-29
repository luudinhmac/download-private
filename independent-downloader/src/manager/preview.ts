import { isThumbnail } from '../shared/thumbnail';
import type { MediaItem } from '../shared/protocol';

interface PreviewElements {
  card: HTMLElement;
  image: HTMLImageElement;
  placeholder: HTMLElement;
  message: HTMLElement;
  title: HTMLElement;
  kind: HTMLElement;
}

export class SelectionPreview {
  private sequence = 0;
  private readonly elements: PreviewElements;

  constructor(elements: PreviewElements) { this.elements = elements; }

  clear(message = 'Chọn ảnh hoặc video để xem trước.') {
    this.sequence++;
    const { card, image, placeholder, title, kind } = this.elements;
    card.dataset.state = 'empty';
    image.hidden = true; image.removeAttribute('src'); image.alt = '';
    placeholder.hidden = false;
    title.textContent = 'Chưa chọn media'; kind.textContent = 'Xem trước';
    this.elements.message.textContent = message;
  }

  async select(item: MediaItem, request: () => Promise<unknown>) {
    this.clear();
    const ownSequence = this.sequence;
    const { card, image, placeholder, message, title, kind } = this.elements;
    title.textContent = item.name;
    kind.textContent = item.kind === 'video' ? 'Video' : item.kind === 'image' ? 'Ảnh' : 'Âm thanh';
    if (item.kind === 'audio') { card.dataset.state = 'unavailable'; message.textContent = 'Mục âm thanh không có ảnh xem trước.'; return; }
    card.dataset.state = 'loading'; message.textContent = 'Đang lấy ảnh xem trước…';
    try {
      const thumbnail = await request();
      if (ownSequence !== this.sequence) return;
      if (thumbnail === null) {
        card.dataset.state = 'unavailable';
        message.textContent = 'Telegram chưa có thumbnail cho mục này. Có thể mở media trong tab Telegram rồi chọn lại.';
        return;
      }
      if (!isThumbnail(thumbnail)) throw new Error('Invalid thumbnail');
      image.src = thumbnail.dataUrl;
      image.alt = `Xem trước ${item.kind === 'video' ? 'video' : 'ảnh'} ${item.name}`;
      await image.decode();
      if (ownSequence !== this.sequence) return;
      image.hidden = false; placeholder.hidden = true; card.dataset.state = 'ready';
      message.textContent = item.kind === 'video' ? 'Thumbnail của video đã chọn.' : 'Ảnh đã chọn để tải.';
    } catch {
      if (ownSequence !== this.sequence) return;
      image.hidden = true; image.removeAttribute('src'); placeholder.hidden = false;
      card.dataset.state = 'unavailable';
      message.textContent = 'Không lấy được ảnh xem trước. Kiểm tra kết nối tab Telegram hoặc quét lại.';
    }
  }
}
