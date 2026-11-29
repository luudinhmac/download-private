# Công nghệ — xác minh ban đầu Gate 1

Mức tin cậy dưới đây phản ánh bằng chứng trong artifact, không xác nhận cấu hình build gốc hoặc runtime server.

| Công nghệ | Version xác minh | Vai trò / bằng chứng | Tin cậy | Nhận xét ban đầu |
|---|---|---|---|---|
| Chrome Manifest V3 | 3 | [manifest](../1.4.6_0/manifest.json), dòng 23; worker dòng 9 | Cao | Entry rõ ràng; cần xét vòng đời worker |
| JavaScript | Không gán edition | 8 bundle `.js` có function/const/async/optional-chain được transform | Cao | Có thể đọc tĩnh; không biết source ban đầu có TS hay không |
| Vue | 2.7.16 | [vendor](../1.4.6_0/chunk-vendors.js), banner dòng 2428, constant dòng 5555; popup main `.use`/`new Vue` | Cao | SFC compile output giữ component; bản build thiếu source SFC độc lập |
| Element UI | 2.15.14 | [vendor](../1.4.6_0/chunk-vendors.js), export `src_0` dòng 69535; [content](../1.4.6_0/content-script.js), import/use dòng 87401/87424 | Cao | UI table/dialog/payment; bundle chứa nhiều component |
| Webpack | Chưa xác minh major/minor | `webpackBootstrap`, `webpackJsonp`, `__webpack_require__` đầu bundle | Cao về công cụ; chưa biết version | Chứa wrapper/module IDs; không coi là source project gốc |
| Babel / vue-loader / cache-loader / css-loader / vue-style-loader | Chưa xác minh resolved version | [popup](../1.4.6_0/popup.js), concat marker dòng 185, 331; [content](../1.4.6_0/content-script.js), marker vue-style-loader dòng 20191 | Cao về loader xuất hiện | Marker đủ nhận dạng pipeline nhưng không đủ dependency graph/build versions |
| Vue CLI / browser-extension plugin | Khai báo `@vue/cli-service ~4.5.15`, extension plugin `latest`; resolved chưa biết | [popup](../1.4.6_0/popup.js), JSON nhúng dòng 2461 | Cao về declaration | Xác nhận dấu vết tooling; không dùng range/latest như resolved version |
| Moment | 2.30.1 | [background](../1.4.6_0/background.js), banner dòng 13224, `hooks.version` dòng 18862 | Cao | Date/subscription/quota; kèm nhiều locale |
| core-js | 2.6.12 | [vendor](../1.4.6_0/chunk-vendors.js), dòng 15937 | Cao | Polyfill; chưa rà advisory/reachability |
| Lodash | 4.17.10 | [vendor](../1.4.6_0/chunk-vendors.js), `VERSION` dòng 15954 trong module Lodash | Cao về code có trong gói | Có đoạn minified dài; chưa lập call graph/call-site audit |
| CryptoJS / MD5 helper | Chưa xác minh | [content](../1.4.6_0/content-script.js), CryptoJS core dòng 5262; MD5 utility được popup import | Cao về sự hiện diện | Thấy dùng key/hash media; không chứng minh dùng mã hóa bảo vệ token |
| Native Fetch / Range / Blob | Browser API, không dependency version | [bridge](../1.4.6_0/content-script-inject.js), dòng 658, 694, 778 | Cao | Media tải ở client; cần kiểm tra integrity/retry/bộ nhớ |
| Chrome Storage | local + session | [background](../1.4.6_0/background.js), safeStorageGet/Set và storeData dòng 22001 | Cao | Lưu metadata/status/auth; chưa schema đầy đủ |
| IndexedDB của Telegram | `tt-data` / `store` / `tt-global-state` | [bridge](../1.4.6_0/content-script-inject.js), dòng 495 | Cao | Đọc state Web A có sẵn; không phải database do extension sở hữu |
| Chrome Identity + Google OAuth | Flow client `response_type=token` | [background](../1.4.6_0/background.js), dòng 22261 | Cao | Cần tài khoản/backend; không biết implementation server |

Có tệp [antd.css](../1.4.6_0/antd.css), nhưng tên tệp không chứng minh ứng dụng dùng Ant Design runtime. Comment nhắc React/Vuex/vue-router trong vendor không đủ kết luận ứng dụng dùng các framework/state manager đó. Không thấy bằng chứng đủ để xác nhận Axios, WXT, Plasmo, Vite, React app, Tailwind, AI hoặc backend framework cụ thể.

## Package metadata nhúng

[Bản trích JSON](../analysis/embedded-package.json) lấy từ [popup](../1.4.6_0/popup.js), dòng 2461. Declaration gồm Vue `^2.6.11`, Element UI `^2.15.6`, Moment `^2.29.4`, CryptoJS `^4.2.0`, core-js `^3.43.0`, webextension-polyfill `^0.8.0`, CLI plugins/service `~4.5.15`. Có serve/build/lint scripts, ESLint config, Less/Stylus tooling và trường license MIT. Từng declaration chỉ chứng minh giá trị metadata được nhúng, không chứng minh mọi plugin được dùng hoặc resolved đúng range đó. Đặc biệt vendor chứa core-js 2.6.12 dù declaration là 3.x; chưa giải thích là transitive dependency, artifact cũ hay nguyên nhân khác.

Các lựa chọn thay thế và so sánh framework mới được hoãn tới phase thiết kế. Không tự áp dụng stack minh họa từ cuộc chat. Không đưa kết luận CVE chỉ dựa trên số version; [dependency review](12-DEPENDENCY-ANALYSIS.md) ghi rõ phần còn thiếu.
