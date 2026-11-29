# Testing — kiểm tra thực hiện và phần còn thiếu

## Đã thực hiện tại Gate 1

| Kiểm tra | Kết quả | Ý nghĩa / giới hạn |
|---|---|---|
| Kiểm kê đệ quy + SHA-256 | 90 tệp, đủ baseline | Chứng minh tình trạng snapshot; không xác minh publisher |
| Node --check 8 JS | 8/8 exit 0 | Chỉ syntax parse, không thực thi extension |
| Parse JSON | 55/55 thành công | Không xác minh semantic schema của metadata/backend |
| Archify parser/static checks | 8 JS, 0 parse errors, 642 maintenance signals | Wrapper/vendor ảnh hưởng metrics; không phải vulnerability scan |
| Đối chiếu source cuối lượt | unchanged=true, 90/90 tệp | Nội dung và danh sách bản gốc trùng baseline |

Chưa chạy build/lint/typecheck/unit/integration/E2E vì không có project config/source suite gốc. Không load unpacked hoặc tương tác tài khoản Telegram thật. Không có kết luận “extension hoạt động tốt” từ syntax success.

## Quan sát runtime cần chuẩn bị sau Gate 1

- Dùng profile thử nghiệm và nội dung được phép: A/K, text/image/video/audio, viewer/Stories, đổi peer/account, đa tab và refresh.
- Network failure: probe 200/206, chunk 408/403/429/500, Range bị bỏ qua, sai Content-Range/truncated response; đối chiếu byte file.
- Queue: một file và nhiều file, peak concurrency/RAM, hủy/retry và tab đóng; phân biệt anchor click với disk completion.
- Auth: Google/email qua tài khoản được phép, logout/login đồng thời, expired token, payment refresh; không thay entitlement để giả Premium.
- Storage/permissions: cache cap/TTL/quota, worker restart, scope theo tab, storage access từ content, malformed event/message.

Kế hoạch automated tests cụ thể cho sản phẩm mới sẽ được thiết kế sau stack/architecture approval. Không thêm bộ test sao chép implementation chỉ để có số lượng kiểm tra.
