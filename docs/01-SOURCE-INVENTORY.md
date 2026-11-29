# Source inventory — hoàn thành Phase 0

## Danh tính

| Thuộc tính | Giá trị và bằng chứng |
|---|---|
| Thư mục tự phát hiện | [1.4.6_0](../1.4.6_0/) — manifest duy nhất trong workspace ban đầu |
| Tên EN | Private video downloader - Telegram Private Video Downloader — [locale EN](../1.4.6_0/_locales/en/messages.json) |
| Tên VI | Trình tải video riêng tư - Tải video Telegram từ kênh riêng tư — [locale VI](../1.4.6_0/_locales/vi/messages.json) |
| Version / Manifest | 1.4.6 / 3 — [manifest](../1.4.6_0/manifest.json), dòng 23–27 |
| ID | `gdfhmpjihkjpkcgfoclondnjlignnaap`, suy ra public key và trùng constant background; không phải xác nhận chữ ký |
| Update URL | Chrome update service, khai báo trong manifest; chưa kiểm tra trạng thái xuất bản hiện tại |

## Inventory đủ tệp

[Danh sách đủ 90 tệp với kích thước, dòng và SHA-256](../analysis/SOURCE-INVENTORY.md). [Bản JSON](../analysis/source-inventory.json) là baseline để kiểm tra bản gốc không đổi; đây là hash tự chụp trong workspace, không phải trust anchor của nhà phát hành.

| Loại | Số tệp | Byte |
|---|---:|---:|
| JavaScript | 8 | 15.372.215 |
| JSON: manifest, locales, metadata | 55 | 259.964 |
| CSS | 2 | 652.008 |
| HTML | 2 | 1.290 |
| Fonts: WOFF2/TTF/WOFF | 3 | 2.228.456 |
| PNG | 10 | 682.294 |
| SVG | 7 | 86.741 |
| WebP | 2 | 1.054 |
| ICO | 1 | 4.286 |
| **Tổng** | **90** | **19.288.308** |

## Entry points và build artifacts

| Tệp | Byte | Dòng | Vai trò |
|---|---:|---:|---|
| [background.js](../1.4.6_0/background.js) | 743.662 | 22.822 | Service worker; tài khoản, thanh toán, storage, status, config |
| [content-script.js](../1.4.6_0/content-script.js) | 3.802.973 | 108.969 | Content entry được manifest nạp; gồm adapter A/K và nhiều dependency |
| [content-scripting-a.js](../1.4.6_0/content-scripting-a.js) | 3.802.973 | 108.969 | Bundle với entry A; khai báo web accessible |
| [content-scripting-k.js](../1.4.6_0/content-scripting-k.js) | 3.802.973 | 108.969 | Bundle với entry K; khai báo web accessible |
| [content-script-inject.js](../1.4.6_0/content-script-inject.js) | 36.115 | 825 | Bridge vào page context; resolve URL/fetch/range/blob/save |
| [chunk-vendors.js](../1.4.6_0/chunk-vendors.js) | 2.855.937 | 82.723 | Vendor chung cho popup và price |
| [popup.js](../1.4.6_0/popup.js) | 105.738 | 2.532 | UI danh sách media, lựa chọn, download, trạng thái user |
| [price.js](../1.4.6_0/price.js) | 221.844 | 2.086 | UI pricing/login/payment |

[popup.html](../1.4.6_0/popup.html) nạp vendor + popup; [price.html](../1.4.6_0/price.html) nạp vendor + price. Cả hai có `#app`. Manifest không có options page, side panel, commands, context menu hay offscreen entry được khai báo. Không từ đó suy luận tất cả API runtime đều vắng mặt.

Ba bundle content có cùng kích thước và số dòng **nhưng hash khác nhau**. Dòng 84 có entry Webpack lần lượt 4/6/7; cách sắp xếp module khác nhau nên diff theo dòng không đo phần trăm trùng code. Chưa chạy đối sánh AST để định lượng deduplication. Manifest chỉ tự nạp content-script, không được cộng cả ba vào chi phí tải mỗi trang.

## Assets, localization và metadata

Có 52 locale, mỗi tệp được kiểm kê chứa tên/mô tả extension. Có icon thương hiệu, icon phương thức thanh toán, ảnh giới thiệu, font Bold 2.144.300 byte và font Element Icons. Nội dung PNG/WebP/font chưa được kiểm chứng trực quan hoặc xác minh quyền sử dụng.

Có [_metadata](../1.4.6_0/_metadata/) với computed_hashes và verified_contents. Sự hiện diện không thay thế việc kiểm chứng chữ ký/nguồn CRX; lượt này không thực hiện xác thực publisher.

## Source recovery

- Đã xác minh Webpack bootstrap, module IDs, Harmony imports/exports và concat marker; [chỉ mục marker](../analysis/module-index.json) giữ số dòng gốc.
- Bundle phần lớn có thể đọc trực tiếp; chưa cần beautify lại hoặc cài Webcrack. Chưa tạo bản deobfuscated và không tuyên bố phục hồi source nguyên bản.
- Không có `.map`, `.wasm`, file project package/lock hoặc source `.vue` riêng. Có metadata JSON nhúng ở [popup](../1.4.6_0/popup.js), dòng 2461, giữ scripts serve/build/lint, dependency ranges và license MIT; không có source/config độc lập để thực thi các scripts đó. [Bản trích metadata](../analysis/embedded-package.json) chỉ được decode JSON, không thực thi bundle. Chuỗi sourceMappingURL nằm trong code thư viện style-loader không phải source map thực của bundle.
- Có comment/tên module và khai báo Vue CLI `~4.5.15` được giữ lại nhưng không thể xác minh resolved CLI/Webpack version, source language trước build hay mã backend. Tách module/dead-code analysis đầy đủ thuộc bước tiếp theo sau Gate 1.

## Tính toàn vẹn và đủ điều kiện

Đủ để phân tích tĩnh entry point, permissions, message, UI, media adapter và protocol client. Chưa đủ cho reproducible build, đo hành vi thực tế hoặc xác minh tính năng trả phí. Không có Git repository trong workspace ban đầu, nên không có commit để pin; dùng SHA-256 baseline. Không di chuyển, sửa hoặc xóa bản gốc.
