# Premium — chờ đánh giá đầy đủ sau Gate 1

Đã thấy gate Free/Premium ở [popup](../1.4.6_0/popup.js), dòng 1204/1212 và [content](../1.4.6_0/content-script.js), dòng 87766. Engine resolve/fetch/blob trong [bridge](../1.4.6_0/content-script-inject.js), dòng 566/694, không cho thấy một API backend chuyên tải byte Premium trong đường đã khảo sát.

**Suy luận cần kiểm chứng:** tải hàng loạt và lựa chọn media có cơ sở để nghiên cứu triển khai độc lập ở client; chưa cần mặc định một backend chỉ vì sản phẩm gốc thu phí. Chưa cấp nhãn A cuối cùng vì thiếu runtime/feature mapping và chưa đánh giá mọi định dạng/kích thước.

| Nhóm | Trạng thái Gate 1 | Điều cần hoàn thành |
|---|---|---|
| Batch/unlimited download | Ứng viên nghiên cứu Category A | Kiểm tra queue, streaming, media resolution, hành vi tải và memory |
| Auth/subscription/payment của sản phẩm gốc | Backend riêng hiện diện | Sản phẩm mới có cần các tính năng thương mại này không là quyết định chủ dự án |
| Feature Premium chưa tìm thấy đủ | Category E tạm thời | Lập matrix mọi gate/flag/entry trước khi xác định A/B/C/D |

Không thể đồng nhất Category D với mọi API riêng của Telegram: cần phân biệt phụ thuộc implementation không ổn định với dữ liệu/model độc quyền không thể thay thế. Phân loại cuối A/B/C/D/E, algorithm/library alternative, ước lượng effort và hạ tầng thuộc Gate 2, chưa hoàn thành ở đây.

Không thay trạng thái Premium, dùng token của sản phẩm gốc hoặc gọi backend trái quyền để mở khóa. Mọi đề xuất kế tiếp là thiết kế độc lập, không sao chép business code hoặc asset.
