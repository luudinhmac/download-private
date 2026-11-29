# Storage — các khóa đã thấy, chưa phải schema hoàn chỉnh

| Khu vực / khóa | Dữ liệu | Giới hạn quan sát / bằng chứng |
|---|---|---|
| Chrome local: googleInfo | email, token, có thể country sau refresh | [worker](../1.4.6_0/background.js), dòng 22290/22450; không ghi token thực |
| Chrome local: installinfo | user_type, export_count, export_used_count, freeUseCount, plan_start/end, flags, khóa ngày | [worker](../1.4.6_0/background.js), dòng 22619 |
| Chrome local: kodepay_install_user_info | Thông tin user từ server | [worker](../1.4.6_0/background.js), dòng 22470; full fields chưa rõ |
| Chrome local: freeRemoteConfigCache | date, data | [worker](../1.4.6_0/background.js), dòng 22714 |
| Chrome local: activeFreeUserCount | activeEndTime, hasActive | [content](../1.4.6_0/content-script.js), dòng 87813 |
| Chrome local: URL-MD5 + _video_list | Media metadata/string legacy | [popup](../1.4.6_0/popup.js), dòng 723; [worker](../1.4.6_0/background.js), compactStoredMediaList dòng 21672 |
| Chrome session: data | Danh sách popup | [worker](../1.4.6_0/background.js), storeData dòng 22001; slice tối đa 200 |
| Chrome local: download_in_progress / download_success / download_failed | Task/status/progress/error | [worker](../1.4.6_0/background.js), dòng 21806; mỗi bucket có cap 50 |
| Popup localStorage: remindLoginInfo | Bộ đếm nhắc đăng nhập theo ngày | [popup](../1.4.6_0/popup.js), dòng 1598 |
| Telegram IndexedDB tt-data/store/tt-global-state | State ứng dụng A được đọc readonly | [bridge](../1.4.6_0/content-script-inject.js), dòng 495; không thuộc storage riêng extension |

Worker có TTL media metadata 24 giờ, limit media list 200, session data 200 và status 50: [constants](../1.4.6_0/background.js), dòng 21650. Đây là giá trị và nhánh cleanup trong mã, không chứng minh job cleanup chạy đúng lịch hoặc tổng dung lượng luôn được chặn theo byte.

Chưa hoàn thành data dictionary, ownership theo tab/account, migration version, synchronization/retention và race-condition review. Session `data` là một khóa chung, cần kiểm tra đa tab trước khi kết luận isolation đúng/sai.
