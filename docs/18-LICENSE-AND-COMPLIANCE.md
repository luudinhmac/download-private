# License và provenance — ghi nhận artifact

Không thấy LICENSE/NOTICE độc lập cho code ứng dụng trong 90 tệp. Tuy nhiên [package metadata nhúng](../analysis/embedded-package.json), từ [popup](../1.4.6_0/popup.js) dòng 2461, **khai báo license MIT**; không được kết luận ứng dụng không có license declaration. Author/repository trong metadata rỗng. Chưa xác minh license text/copyright holder/phạm vi đối với code và từng asset.

[Vendor](../1.4.6_0/chunk-vendors.js) giữ các banner MIT/BSD của thư viện, ví dụ Vue dòng 2428, Lodash dòng 15948 và các notice khác. Banner của dependency không tự xác minh quyền đối với brand/ảnh/font. Declaration MIT trong metadata được ghi nhận như bằng chứng, không tự coi là xác nhận provenance hoặc quyền của mọi tài nguyên trong gói.

Có [_metadata](../1.4.6_0/_metadata/) và update_url Chrome trong manifest; chưa xác minh signature của original CRX, chủ sở hữu, Chrome Web Store listing, điều khoản nhà cung cấp hoặc license của từng asset/font. Public key và OAuth client ID không phải secret credential; không sao chép chúng làm định danh cho sản phẩm độc lập.

Trong lượt này bản gốc chỉ được đọc; không sửa license/auth/payment/subscription hoặc gọi dịch vụ nhà cung cấp. Tài liệu mô tả hành vi và ranh giới; không cho phép dùng lại code/asset nếu thiếu quyền. Việc xác minh pháp lý/điều khoản cụ thể chưa thực hiện và không có kết luận pháp lý ở Gate 1.

Trước release độc lập cần provenance và license inventory đầy đủ, asset thay thế/được phép, accounts/OAuth client riêng nếu cần, privacy disclosures theo dữ liệu thực và compliance review theo chính sách hiện hành ở thời điểm phát hành. Chưa đánh giá release readiness.
