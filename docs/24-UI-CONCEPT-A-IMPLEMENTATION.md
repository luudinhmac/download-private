# Triển khai UI concept A — Thư viện media 0.1.0

Ngày 2026-11-27, chủ dự án duyệt concept A và kế hoạch P0–P5. Lượt triển khai giữ kiến trúc MV3 và download engine, dùng TypeScript/HTML/CSS thuần, không cài framework hoặc dependency mới. Extension tham chiếu giữ read-only. Chỉ fixture tổng hợp được dùng khi kiểm thử; không mở Telegram thật hoặc truy cập credentials.

## Phạm vi đã triển khai

| Vùng | Hành vi hiện tại | Evidence |
|---|---|---|
| Design system | Semantic tokens Light/Dark, system font, blue accent, focus, reduced-motion, local SVG controls | [tokens](../independent-downloader/src/ui/tokens.css), [icons](../independent-downloader/src/ui/icons.ts) |
| Manager shell | Sidebar, source/status, library, inspector, task panel, Lượt tải và Lịch sử phiên | [markup](../independent-downloader/src/entrypoints/manager/index.html), [styles](../independent-downloader/src/entrypoints/manager/style.css) |
| Gallery | Grid/List, tên A–Z, thứ tự quét/đảo thứ tự, filter/search, checkbox; preview selection độc lập checked set | [MediaGallery](../independent-downloader/src/manager/gallery.ts) |
| Danh sách dài | Trên250 mục dùng row windowing, overscan và pin focused card; Home/End/Arrow, Enter mở preview, Space chọn checkbox | [gallery](../independent-downloader/src/manager/gallery.ts) |
| Thumbnail | Hai job active, loại queued job ngoài window, cache96 completed và encoded budget4MiB | [ThumbnailQueue](../independent-downloader/src/manager/thumbnail-queue.ts) |
| Preview | Native dialog, previous/next, Escape/focus return, giữ video element; ảnh full chỉ sau click, URL được thu hồi khi đóng/đổi mục | [Workspace](../independent-downloader/src/manager/workspace.ts), [readFullImage](../independent-downloader/src/entrypoints/manager/main.ts) |
| Lượt tải | Hàng đợi tuần tự trong manager, per-file state/byte progress, speed/ETA sau có dữ liệu; retry mở lại directory picker trong gesture | [controller](../independent-downloader/src/entrypoints/manager/main.ts), [TaskBoard](../independent-downloader/src/manager/tasks.ts) |
| Lịch sử | Tối đa200 file sau writer.close, trong RAM, clear có xác nhận; dọn completed không xóa file hay lịch sử | [tasks](../independent-downloader/src/manager/tasks.ts), [dialogs](../independent-downloader/src/ui/dialogs.ts) |
| Popup | Snapshot thật, tối đa12 mục, filter/search nhóm xem nhanh, checkbox sync; open/focus manager thay vì tạo bản trùng | [popup](../independent-downloader/src/entrypoints/popup/main.ts), [openManager](../independent-downloader/src/manager/open-manager.ts) |
| UI communication | Broker metadata-only, strict schemas, sender/path/window checks; không gửi media download bytes/file handles qua broker | [ui-protocol](../independent-downloader/src/shared/ui-protocol.ts), [UI relay](../independent-downloader/src/core/ui-relay.ts) |
| Settings | Theme/system follow, Grid/List, density/thumbnail/motion, default naming; versioned/validated preferences, storage.onChanged sync | [schema](../independent-downloader/src/shared/preferences.ts), [store](../independent-downloader/src/ui/preferences.ts) |
| Branding | Product mark local và manifest raster icons16/32/48/128, không mô phỏng logo Telegram | [vector](../independent-downloader/public/icon.svg), [export script](../independent-downloader/scripts/create-icons.mjs), [manifest config](../independent-downloader/wxt.config.ts) |

## Eligibility và giới hạn security

[eligibility](../independent-downloader/src/adapters/eligibility.ts) dùng `allowed | denied | unknown`; chỉ `allowed` mới được thumbnail, review hoặc read. Policy không có/không tương thích không được coi là allowed. Candidate DOM K cũng bind account; message/peer/source context vẫn được kiểm tra. Khi backend trả mã denied/unknown, manager invalidate item và bỏ khỏi checked set.

K dùng `appMessagesManager.canForward` như **gate bảo thủ**, cộng noforwards/TTL/paid-preview và account guards; không override policy. Đối chiếu [Web K canForward](https://github.com/morethanwords/tweb/blob/master/src/lib/appManagers/appMessagesManager.ts) và [peer noForwards](https://github.com/morethanwords/tweb/blob/master/src/lib/appManagers/appPeersManager.ts). Việc client cho forwarding chưa được trình bày như một certificate cho mọi loại download; compatibility trên phiên Web K đang deploy vẫn cần live test được chủ tài khoản cấp phép.

A legacy adapter đọc cached global-state record rồi chọn context. Chỉ chấp nhận explicit `isForwardingAllowed`, message/chat identity, known chat và không có protection/TTL/ephemeral/paid flag; private peer ngoài self-chat chưa xác minh đủ nên fail closed. [Web A protection selectors](https://github.com/Ajaxy/telegram-tt/blob/master/src/global/selectors/messages.ts) là nguồn đối chiếu. Schema thay đổi hoặc cache thiếu có thể làm media được phép lưu thực tế bị từ chối; không có fallback né protection. Broad IndexedDB read của A vẫn là limitation, không claim đã giải quyết toàn bộ SEC-03.

Policy được revalidate khi preview/open, trước/sau read và khi ACK. Fixtures kiểm tra denied/unknown không bắt đầu media fetch, account đổi bị từ chối, protection đổi giữa transfer khiến writer abort. Không thử download media được bảo vệ trên Telegram thật và không khẳng định có bypass.

[image-budget](../independent-downloader/src/shared/image-budget.ts) đọc dimensions raster trước expensive decode, giới hạn32 megapixel; full Blob16MiB. Đây là resource guards, không phải peak RAM bound hoặc bảo đảm tuyệt đối mọi image parser an toàn. Bounded chunk và header checks không chứng minh provenance của bytes khi MAIN world bị compromised.

## Vòng đời và privacy

- Manager giữ file handle/writer và task state; đóng manager vẫn disconnect/cancel. Không có background download hoặc resume. Worker thêm UI broker, không giữ download bytes.
- Popup mất manager sẽ bỏ snapshot; không lấy journal cũ làm trạng thái live. Manager có retry kết nối broker hữu hạn khi port đóng, không polling hoặc keepalive interval.
- Popup có filename/kind/selection, counters và raster thumbnail bounded; tất cả chỉ trong session memory. Không có telemetry collector/backend riêng.
- Preferences chỉ chứa UI/naming settings. Journal vẫn chỉ state/bytes/total/time, coalesce transfer750ms, không lưu private descriptors hoặc file handle.
- File hoàn tất sau close; abort có thể để lại file đích mới rỗng. Không được coi file rỗng đó là completed hoặc tự phục hồi file đã hỏng từ bản cũ.
- History chỉ ghi completion ở RAM, giới hạn200. Settings reset/clear history có confirm; không xóa file đã lưu trên máy.
- Object URL ảnh đầy đủ được revoke khi đổi mục/đóng dialog/unload. Video giữ relay riêng, stop theo selection/scan/batch/disconnect.

## Phạm vi chưa triển khai hoặc chưa xác minh

- Không có pause/resume, queue chạy sau đóng manager, persistent download history, Open file/folder, folder permission persistence, concurrency setting hoặc notifications API.
- Contextual/floating buttons trong Telegram chưa được thêm. Đây là nhánh mở rộng sau compatibility/eligibility validation, không có toggle giả trong Settings.
- Generic documents/audio history/A history, date/size sorting và metadata duration/estimated selected total chưa có. UI không tự dựng số hoặc ngày.
- Chưa có benchmark CPU/RAM/throughput hoặc download nhiều GiB; workload5000 mục chứng minh bounded card count/selection/navigation trong fixture, không thay đo tài nguyên.
- Chưa kiểm chứng native Windows pickers trên profile thật. Fixtures kiểm tra user activation/native receiver và dùng OPFS thật.
- Chưa live-test policy và UI này trên tài khoản Telegram của chủ dự án. Kết quả fixture không bảo đảm tương thích mọi A/K deployment.
- Không tạo CRX/key, không publish Store, không commit/push. Floorplan hiện có là snapshot0.0.11 và cần refresh riêng nếu muốn phản ánh modules0.1.0.

## Kiểm thử

[Unit tests](../independent-downloader/tests/unit/preferences.test.ts) kiểm tra schema preferences, bounded UI metadata/actions, raster header budget và native-policy behavior. Các unit reader/protocol/selection/naming cũ vẫn được giữ.

[Integration mới](../independent-downloader/tests/e2e/workspace.spec.ts) kiểm tra:

1. Settings/theme/view persistence, selection qua Grid/List và không fetch original khi chỉ đổi giao diện.
2. 5000 media, card DOM bounded, Home/End và stable checkbox; không full media prefetch.
3. Denied/unknown disables actions và không đọc media; re-scan có thể nhận policy allowed.
4. Protection đổi trong transfer abort file chưa commit.
5. Full image on demand, decode/dimensions, URL cleanup, hash file đã lưu; history chỉ sau close.
6. Popup snapshot/checkbox sync, reuse manager, popup đóng không hủy download và manager đóng xóa live snapshot.
7. Responsive1440/1024/820/768/390/320, system dark, reduced-motion và validation/focus của dialog.
8. Retry file lỗi qua picker mới trong user gesture, hash đúng; dọn completed giữ file/lịch sử.

Các [regression download](../independent-downloader/tests/e2e/download.spec.ts) và [history](../independent-downloader/tests/e2e/history.spec.ts) giữ hash, ACK, range, cancellation, dedup, thumbnails và playback. Fixture được bổ sung native eligibility contract; test late failure đổi metadata **sau** scan để kiểm tra đúng race thay vì chọn item đã biết ineligible.

Kết quả chạy cuối và screenshot được ghi sau verification. Gate của design skill được đánh giá riêng: các quy tắc marketing hero/moments không đại diện cho compact extension app; không dùng gate để khẳng định runtime Chrome API hoạt động qua HTTP.

## Cập nhật trên Chrome

1. Đóng manager và popup cũ.
2. `chrome://extensions` → Reload extension đang trỏ `.output/chrome-mv3-production`.
3. Reload tab Telegram để content/page bridge cùng phiên bản.
4. Mở extension, kiểm tra0.1.0; chọn nguồn và quét.
5. Thử media test được phép lưu trước, xem preview, chọn batch và đối chiếu file trên máy.

UI/navigation và controller được phân tách vào modules thay vì thay framework. Palette, typography, local icons và motion theo concept đã duyệt; không dùng ảnh stock, borrowed product logos, WebGL, hero hoặc carousel trong công cụ này.
