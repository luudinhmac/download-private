# Dependencies — inventory ban đầu

[Bảng version và bằng chứng](02-TECHNOLOGY-STACK.md) xác nhận Vue, Element UI, Moment, core-js, Lodash và dấu vết CryptoJS/loader. Có [package metadata nhúng](../analysis/embedded-package.json) với dependency ranges và build/lint scripts; không có package manifest độc lập/lockfile để xác nhận dependency tree đầy đủ hoặc integrity của từng package. Có source license banner và declaration MIT trong package metadata nhưng chưa có SBOM.

| Nhóm | Quan sát | Việc còn lại |
|---|---|---|
| UI | Vue/Element UI trong vendor và content | Phân biệt component thực dùng với code bundled |
| Date/locales | Moment và nhiều locale trong worker/content | Đo nhu cầu locale/timezone thực và có thể giảm bundle đến đâu |
| Polyfill/util | core-js/Lodash/CryptoJS helpers | Call graph, reachability và advisory theo phiên bản chính xác |
| Bundler/loaders | Webpack runtime + Vue/Babel/CSS loader paths | Khôi phục module boundary; không tự suy phiên bản CLI |
| Dịch vụ ngoài | Google, tgvideodownload, gmplus | Hợp đồng API, dữ liệu gửi đi, failure/offline behavior |
| Telegram internals | DOM classes, rootScope, IndexedDB, stream/progressive | Compatibility matrix A/K, fallback và version drift |

Không tuyên bố package an toàn hoặc dễ bị tấn công chỉ vì version cũ. Chưa chạy npm audit: workspace gốc không có manifest độc lập/lockfile để audit đúng cây dependency resolved; ranges nhúng không thay lockfile. Rà CVE với nguồn primary và call-site analysis thuộc phase security/dependency tiếp theo.

Không có bằng chứng đủ về package manager, backend framework, React app, AI SDK hoặc cloud database. Comment thư viện có chữ React/Vuex không xác minh dependency trực tiếp của sản phẩm.
