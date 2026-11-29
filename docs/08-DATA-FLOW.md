# Data flow — sơ bộ Gate 1

```mermaid
flowchart TD
  A[DOM / Telegram state đang mở] --> B[Media metadata: id, pid, URL, loại, tên]
  B --> C[Content adapter và danh sách popup]
  C --> D[DOM CustomEvent download request]
  D --> E[Page bridge resolve và Range Fetch]
  E --> F[Buffers / Blob trong browser]
  F --> G[Anchor download]
  E --> H[Status và progress]
  H --> I[Content chuyển message]
  I --> J[Worker lưu Chrome Storage]
  J --> C
  K[Google/email auth] --> L[Backend user info/pay info]
  L --> M[Local installinfo / quota]
  N[Remote config gmplus] --> M
  M --> C
```

Nguồn: [bridge](../1.4.6_0/content-script-inject.js), dòng 171/249/466/495/694; [worker](../1.4.6_0/background.js), dòng 21806/21957/22261/22548; [popup](../1.4.6_0/popup.js), dòng 682.

Đã thấy metadata media được giữ trong Chrome Storage. Chưa tìm thấy upload byte media lên backend nhà cung cấp trong đường đã đọc; đây là giới hạn quan sát, không phải chứng nhận không exfiltration cho mọi chức năng. Auth gửi access_token Google đến endpoint đổi token; không lưu giá trị credential trong hồ sơ này.

Task `success` được phát sau khi hàm tải gọi anchor click và trả về; code không có bằng chứng theo dõi hoàn tất ghi file trên đĩa bằng Chrome downloads API. Vì thế status này cần được diễn giải theo mức xác nhận của client.

Chưa lập đầy đủ message/authentication/external-dependency sequence hoặc data retention audit. Xem [kiến trúc sơ bộ](03-ARCHITECTURE-ANALYSIS.md).
