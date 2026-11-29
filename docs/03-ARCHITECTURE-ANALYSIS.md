# Kiến trúc hiện tại — khảo sát Gate 1

## Components và entry points

Manifest tự nạp [content-script.js](../1.4.6_0/content-script.js) tại document_end trên Telegram Web, đăng ký [background.js](../1.4.6_0/background.js) làm service worker và [popup.html](../1.4.6_0/popup.html) làm action popup. [price.html](../1.4.6_0/price.html) là trang bổ sung cho pricing, được khai báo web accessible theo host nhà cung cấp.

Content entry import adapter A (`772c`) và K (`1eab`), Vue/Element UI, storage/media/payment helpers; xem [content](../1.4.6_0/content-script.js), dòng 87382. `bootstrapContentScript` phát hiện `/a` hoặc `/k`, quét DOM, đăng ký MutationObserver và polling 3 giây. `injectScript` dòng 87733 chèn `<script src=...content-script-inject.js>` vào trang. Bridge chạy với DOM/page globals để resolve media qua `window.rootScope` hoặc IndexedDB Telegram.

```mermaid
flowchart LR
  U[Người dùng] --> P[Popup Vue + Element UI]
  U --> T[Telegram Web A hoặc K]
  P -->|tabs.sendMessage| C[Content entry và adapter A/K]
  T -->|DOM và media viewer| C
  C -->|CustomEvent download| B[Bridge trong page context]
  B -->|State và URL nội bộ| T
  B -->|Fetch Range rồi Blob và anchor| F[Tệp tải về]
  B -->|CustomEvent status| C
  C -->|runtime.sendMessage| W[Service worker]
  W --> S[Chrome Storage local/session]
  W -->|runtime message / storage changes| P
  W --> A[Backend tài khoản và thanh toán]
  W --> R[gmplus remote config]
  W --> G[Google OAuth]
```

Sơ đồ chỉ mô tả các đường đã đọc; không khẳng định network thực tế đã thành công. Byte media trong đường này đi qua context Telegram/browser, không qua worker backend riêng của extension.

## Message flow quan sát được

```mermaid
sequenceDiagram
  participant P as Popup
  participant C as Content script
  participant B as Injected bridge
  participant T as Telegram page / media route
  participant W as Worker
  participant S as Chrome Storage
  P->>C: tabs.sendMessage single_download_popup / download
  C->>B: DOM CustomEvent download-request:v1
  B->>T: Resolve nguồn A/K hoặc DOM fallback
  B->>T: Fetch Range requests
  T-->>B: Bytes / response headers
  B->>B: Ghép buffers, Blob, anchor click
  B-->>C: download-status:v1
  C->>W: download_status_update
  W->>S: Lưu status buckets
  W-->>P: downloadStatus
```

Tên message khác nhau giữa dữ liệu `tvd_session` và đường popup legacy; [popup](../1.4.6_0/popup.js), dòng 1230; [content status handler](../1.4.6_0/content-script.js), dòng 88268. Chưa lập protocol matrix đầy đủ; response/cancellation/timeouts còn phải xác minh.

## State, lỗi và lifecycle

Media list/status/quota/auth dùng Chrome Storage. Worker có `tvdPopupOpen` trong RAM; không chứng minh trạng thái này phục hồi sau worker restart. Chrome xác nhận global variables mất khi worker kết thúc: [service worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle). Rủi ro ở đây là khả năng lệch trạng thái UI, chưa phải bằng chứng mất task download vì đường byte download ở page.

Có `safeStorageGet/Set`, cleanup cache, xử lý extension context invalidated, cleanup observer/interval và kiểm tra account token trước khi apply refresh. Đây là các biện pháp bảo vệ có sẵn, cần giữ khi đánh giá kiến trúc. Cũng có nhánh code sau `if (installinfo) return installinfo` trong `kodepaySuccess` có vẻ không tới được với object installinfo; chưa hoàn thành dead-code analysis toàn bundle.

## Giới hạn phân tích tự động

[Workbench Archify](../.archify/code-analysis-extension-20261125-235300/analysis/repo.analysis.html) đọc 8 JS thành công, adapter TypeScript 5.9.3 của **công cụ phân tích**, không phải version TypeScript của extension. Runtime require Webpack, DOM event và Chrome messages không được thể hiện đầy đủ bằng static module import graph. Không dùng graph ít cạnh để kết luận kiến trúc ít coupling. Chưa hoàn thành các sơ đồ authentication/feature/dependencies và source recovery của Phase 1–3.
