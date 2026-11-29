# Feature matrix — bằng chứng sơ bộ, chưa hoàn tất Phase 4

| ID | Nhóm tính năng | Bằng chứng / luồng | Free/Premium quan sát | Trạng thái |
|---|---|---|---|---|
| F01 | Nút tải trên Telegram Web A/K | [content](../1.4.6_0/content-script.js), `runContentScan` dòng 87594, adapter A/K | Gọi logic `getFreeCount` ở các luồng tải | Code hiện diện; chưa runtime |
| F02 | Tải video/ảnh/audio | [bridge](../1.4.6_0/content-script-inject.js), `normalizeMedia`, `getAContentDocument` dòng 520 | Không có engine thuật toán Premium riêng được chứng minh tại Gate 1 | Code hiện diện |
| F03 | Danh sách và chọn media trong popup | [popup](../1.4.6_0/popup.js), BatchDownload dòng 682, mounted/read storage | UI có danh sách; tải lẻ từ bảng bị chặn nếu Free tại dòng 1204 | Code hiện diện |
| F04 | Batch download | [popup](../1.4.6_0/popup.js), `batchDownload` dòng 1212; [content](../1.4.6_0/content-script.js), `getFreeCount` dòng 87766 | Free bị chặn trong các gate này | Code hiện diện; chưa xác minh mọi entry |
| F05 | Tiến trình, queued/resolving/downloading/success/failed, Retry UI | [bridge](../1.4.6_0/content-script-inject.js), DOWNLOAD_STATUS dòng 102; [content](../1.4.6_0/content-script.js), `handleDownloadStatusEvent` dòng 88268 | Chưa lập mapping plan toàn bộ | Code hiện diện; success chưa đồng nghĩa disk write hoàn tất |
| F06 | Media viewer và Stories | [bridge](../1.4.6_0/content-script-inject.js), các selector `.media-viewer-movers`, `#stories-viewer`, `#StoryViewer`; adapter có handler | Chưa xác minh feature gating đầy đủ | Code hiện diện; chưa test Stories |
| F07 | Google login và email verification code | [background](../1.4.6_0/background.js), `google_login` dòng 22261, send-code/email-login | Dùng backend tài khoản | Code hiện diện |
| F08 | Subscription/refresh sau thanh toán | [background](../1.4.6_0/background.js), refresh dòng 22430, `kodepaySuccess` dòng 22548 | Free/Monthly/Quarterly/Lifetime xuất hiện trong logic | Không xác minh plan còn bán hiện tại |
| F09 | Payment methods và vùng | [background](../1.4.6_0/background.js), country list dòng 21649, create order dòng 22515; [price](../1.4.6_0/price.js) | Có logic hạn chế vùng thanh toán, không phải hạn chế quyền truy cập Telegram | Chưa gọi dịch vụ |
| F10 | Quota, reset ngày và remote flags | [background](../1.4.6_0/background.js), dòng 22579–22641 | Mặc định 3; remote freeUseCount/activeRate/discount có thể thay đổi | Static; chưa kiểm tra chuyển ngày |
| F11 | Copy URL một/nhiều mục | [popup](../1.4.6_0/popup.js), `batchCopy` dòng 1320, `singleCopy` dòng 1335, Clipboard API | Chưa trace đủ gate | Code hiện diện |
| F12 | Clear All / Force Download | [popup](../1.4.6_0/popup.js), `clearAll` dòng 1143, `forceDownd` dòng 1179 và message force_download_popup | Chưa xác minh phạm vi tác động mọi adapter | Code hiện diện; không coi Force Download là bypass đã chứng minh |

Mỗi tính năng còn cần hồ sơ input/output, mọi permission, storage/API, error path và acceptance criteria như [analyst.md](../analyst.md) yêu cầu. Không coi bảng sơ bộ này là phê duyệt Gate 2. Không phát hiện tính năng AI, export CSV, cloud sync hoặc scheduled automation chỉ vì chúng xuất hiện như ví dụ trong cuộc chat.
