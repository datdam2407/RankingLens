# RankLens – kiểm tra từng URL, so sánh SEO và từ khóa tại Mỹ

## So sánh 2–6 website

- Mở **So sánh**. Dán danh sách vào ô đầu (mỗi URL một dòng hoặc ngăn bởi `vs`), hoặc thêm từng bên. Ví dụ giả lập: `https://orbit.example/ vs http://lunar.example/ vs https://zenith.example/`. Các miền `.example` không phải trang thật: bấm **Xem ví dụ** để trải nghiệm bằng dữ liệu giả lập, không gửi yêu cầu ra mạng.
- **So sánh SEO** kiểm tra tối đa hai URL đồng thời. Với bản ngoại tuyến, chọn HTML riêng cho từng trang hoặc dùng báo cáo trong Lịch sử. Thay đổi URL sẽ gỡ báo cáo cũ khỏi dòng tương ứng. Nếu chỉ có tệp truy vấn, chọn **Chỉ so từ khóa US** mà không cần quét web.
- Bảng chỉ chấm trên **giao của các tiêu chí có kết quả** ở các trang hợp lệ, vẫn áp dụng giới hạn điểm nếu có lỗi nghiêm trọng. Số trong ngoặc là số tiêu chí chung từng nhóm. Đọc điểm kiểm tra riêng bên dưới để biết khác biệt do phạm vi. Bỏ qua trang lỗi hoặc trùng URL đích và thông báo riêng. Không suy ra chất lượng toàn tên miền từ trang chủ.
- Chọn trang trong **Điểm mạnh & việc cần làm** để xem các tiêu chí đạt mà ít nhất một bên chưa đạt và ngược lại. Mở từng dòng xem bằng chứng và cách xử lý. Bấm tên cột để mở báo cáo đơn. Xuất CSV riêng cho SEO và từ khóa. Bản xuất có thể chứa dữ liệu riêng tư: chỉ lưu ở nơi được phép.

### Đối chiếu từ khóa

- **Cụm từ trên trang** đọc từ tiêu đề và H1–H6. Không coi xuất hiện trên trang là hiệu quả tìm kiếm. **Số liệu US** chỉ hiện khi có dữ liệu thực nhập, báo cáo trong phiên hoặc dữ liệu nhà cung cấp; ví dụ giả lập luôn có nhãn riêng.
- Nhập CSV/TSV theo từng bên, chọn cấp URL hoặc hostname. Dùng các cột `Query`, `Clicks`, `Impressions`, `CTR`, `Position`, `Country`, `Page` hoặc `Keyword`, `Rank`, `Volume`. Chọn cùng kỳ, quốc gia, thiết bị, phạm vi và cùng cách đo. Khi gộp cả hostname, số nhấp và hiển thị được cộng, CTR và vị trí tính theo hiển thị nếu đủ dữ liệu. Không trộn các kỳ trùng lặp. Nếu tệp không có Country/Page, phải lọc thủ công trước. Chỉ nhập dữ liệu được phép sử dụng.
- Đổi **Mốc** để lọc truy vấn chung, chỉ thấy ở mốc, chưa thấy ở mốc và mốc xếp sau. Không thấy truy vấn trong một bản xuất không có nghĩa website không xếp hạng. Danh sách nổi bật ưu tiên lượt nhấp, sau đó hạng 1–10. Thứ hạng thấp về số tốt hơn; volume là nhu cầu tìm kiếm, không phản ánh traffic website. Không gán lượt nhấp giả cho đối thủ.
- **Tra hạng US**: tùy chọn DataForSEO Labs, yêu cầu `ENABLE_RANKINGS=true` và `DATAFORSEO_AUTH` trên bản cài đặt riêng. Tắt mặc định. Mỗi lần phải xác nhận chi phí, chỉ lấy tối đa 100 mục organic theo hostname, tiếng Anh tại Mỹ. Đây là ước tính bên thứ ba, không phải GSC của đối thủ. Không có API, vẫn có thể đối chiếu bằng bảng dữ liệu đã được cấp quyền.

### Quyền riêng tư

Không dùng mô hình AI hay dịch vụ LLM để xử lý dữ liệu khách hàng. Mã đọc HTML, CSV, so khớp và chấm điểm theo quy tắc. HTML và CSV nhập thủ công ở giao diện chỉ xử lý trong trình duyệt. Không có analytics, không lưu lịch sử vào cơ sở dữ liệu. Chọn **Xóa phiên** để bỏ bảng so sánh hoặc tải lại để xóa cả lịch sử. Đừng đưa tệp, bản xuất, token hoặc ảnh chụp của khách hàng vào Git, phiếu hỗ trợ hay lời nhắc AI.

Luồng quét so sánh chỉ gửi URL công khai tới máy chủ RankLens để đọc trang, tệp công khai liên quan và các đích chuyển hướng; không tự gọi các nhà cung cấp đo ngoài. **Tra hạng US** chỉ gửi hostname tới DataForSEO sau xác nhận riêng. Tính năng quét đơn có các đầu nối tùy chọn khác như liệt kê dưới đây; để trống khóa để không chia sẻ URL hoặc từ khóa cho bên thứ ba. Không bao giờ nhập URL có dữ liệu cá nhân, phiên đăng nhập hoặc tham số bí mật.

## Giới thiệu

Ứng dụng tiếng Việt dùng React, Vite và Node.js. Dùng cho cá nhân hoặc môi trường nội bộ. Không có tài khoản người dùng, cơ sở dữ liệu, tác vụ chạy định kỳ hay cơ chế tự đổi nội dung website được kiểm tra.

## Chạy ứng dụng

**Không cần cài đặt để kiểm tra tệp:** giải nén bộ bàn giao và mở `RankLens-Offline.html` bằng trình duyệt hiện đại, chọn **Nhập HTML**. Chế độ này dành cho HTML/CSV có sẵn, không kết nối mạng để đọc URL. Từ mã nguồn có thể tạo lại tệp này bằng `npm run offline`.

**Quét URL qua máy chủ:**

Cần Node.js 22.18+ (hoặc 24 LTS), npm và quyền kết nối ra ngoài cho các trang bạn được phép kiểm tra. Trong thư mục dự án đã giải nén:

```sh
npm ci
npx playwright install chromium --only-shell
npm run build
npm start
```

Máy chủ dùng cổng 5173 trừ khi đặt `PORT`. Dùng `npm run dev` khi phát triển. Trên Linux cần thư viện hệ thống phù hợp cho Chromium. Nếu trình duyệt cô lập không thể khởi động, ứng dụng vẫn phân tích HTML nguồn và báo chưa đo ở các mục DOM. Không tắt sandbox để chạy mã của trang lạ. `npm test` chạy các ca kiểm thử tách biệt khỏi Internet. `npm run lint` kiểm tra mã.

Cần chạy cả máy chủ Node khi phân tích URL. Hosting chỉ phục vụ tệp tĩnh không cung cấp `POST /api/audit`. Khi môi trường xem trước từ chối yêu cầu tới máy chủ (ví dụ HTTP 403), đừng xem báo cáo trước đó là kết quả mới. Có thể dùng **Nhập HTML** cho trang thuộc quyền quản lý của bạn.

## Sử dụng

1. Màn hình ban đầu là **Báo cáo mẫu** hoàn toàn giả lập trên miền `.example`. Đây không phải kết quả đo của khách hàng. Nhập URL công khai để tạo báo cáo riêng.
2. **Kiểm tra SEO**: dán một URL công khai, chọn **Phân tích**. Báo cáo mới mang nhãn **Quét URL**. Bấm một trong 8 thanh điểm hoặc các trạng thái để lọc. Mỗi mục có bằng chứng, phương pháp và đề xuất. **Chi tiết kỹ thuật** cho biết dữ liệu nào được thu thật. Không gửi đường dẫn riêng tư, có khóa truy cập hoặc có tác dụng thay đổi dữ liệu.
3. **Nhập HTML**: nhập URL dự kiến, chọn tệp hoặc dán HTML tối đa 3 MiB. Web Worker phân tích dưới dạng dữ liệu văn bản trong trình duyệt; không mở URL, chạy script hay chuyển tệp tới máy chủ. HTTP, robots, chỉ mục, hiệu năng thực địa và các mục cần trình duyệt thật sẽ không có kết quả.
4. **Từ khóa**: mở nhóm để xem từ khóa phụ, câu hỏi tiếng Anh, vị trí chèn, nội dung khác biệt và gợi ý theo kênh. Gợi ý dựa vào chủ đề, không phải số lượng tìm kiếm hoặc dữ liệu top 10. Các trang tiếng Anh có tiêu đề và H1 rõ ràng cho kết quả phù hợp nhất. Hãy xem xét các nhóm như các phần trên cùng một trang, không tạo hàng loạt trang gần giống nhau.
5. **Nhập CSV từ khóa**: xuất truy vấn Search Console hoặc Bing Webmaster Tools, lọc đúng quốc gia Hoa Kỳ, đúng URL và kỳ báo cáo. Nhập tệp UTF-8 hoặc dán bảng dữ liệu, gồm cột `Top queries`, `Grounding queries`, `Query` hoặc `Keyword`. Các cột tùy chọn: `Country`, `Page`, `Clicks`, `Impressions`, `CTR`, `Position`, `Volume`. Khi có hai cột Country và Page, ứng dụng lọc lại US và URL, đồng thời báo khi có nhiều URL cùng miền cho một truy vấn. Khi không có hai cột này, bạn chịu trách nhiệm lọc trước. Không nhầm impressions với lượt tìm kiếm hàng tháng. Ô trống là chưa biết, không phải 0.
6. **Xuất báo cáo**: bảng kiểm CSV, từ khóa CSV 14 cột, JSON hoặc bản in. Lịch sử tối đa 15 báo cáo trong bộ nhớ thẻ hiện tại, không lưu khi tải lại. Kết quả không thay đổi website gốc.

## Cách tính điểm và giới hạn

- Tám trọng số lần lượt 20/20/18/12/10/8/7/5. Mỗi nhóm dùng tỷ lệ điểm có trọng số của các kiểm tra có kết luận: đạt 100%, cảnh báo 50%, lỗi 0%. Loại trừ mục chưa đo; nếu cả nhóm chưa đo, tổng được chuẩn hóa theo các nhóm còn lại. Luôn đọc số mục có dữ liệu cùng điểm. Mức 100/100 trong một nhóm không xác nhận tất cả yêu cầu đã đạt.
- HTTP không phải 200 hoặc HTML trên 2 MiB: giới hạn nhóm hạ tầng 40/100. `noindex`, chặn Googlebot hoặc sai canonical: giới hạn toàn trang 35/100. Cảnh báo Web Risk: 0/100. Đây là quy tắc nội bộ; không phải công thức xếp hạng của Google. Việc Google có thể thu thập trang không có nghĩa URL đã được lập chỉ mục.
- Quét từng trang công khai, không quét toàn bộ website. Máy chủ xác minh URL và địa chỉ công khai, xét robots.txt, có giới hạn chuyển hướng và kích thước. Không giả mạo bot, không thử vượt xác minh, không kiểm tra quyền truy cập WAF bằng giả lập danh tính. Kiểm tra bot là đối chiếu quy tắc robots. Chỉ đọc tệp gốc cùng nguồn, không tải mọi sitemap con hoặc đích của mọi liên kết. Giới hạn HTML 3 MiB, sitemap 5 MiB, robots 500 KiB. Dung lượng header tính gần đúng. Giao thức là phiên đã thương lượng, không phải phép thử tất cả cấu hình máy chủ.
- Sau khi có phản hồi công khai, các nhánh Playwright, tệp gốc và dịch vụ đo chạy song song. Trình duyệt phát lại trang đã tải và tối đa 24 tài nguyên mã cùng nguồn có giới hạn, không dùng phiên đăng nhập, chặn điều hướng khác. Kết quả DOM, GPC, axe-core và lỗi JS chỉ mang tính sàng lọc. Trang dùng tài nguyên khác miền, quảng cáo, lazy load, API cần phiên hoặc vị trí địa lý có thể hiển thị khác. Không giả định kết quả phản ánh IP tại Mỹ. Không xác nhận tuân thủ WCAG, luật Mỹ, hoặc tính đúng đắn của nội dung chỉ từ quét tự động.

## Nguồn số liệu tùy chọn

Mặc định không gọi nhà cung cấp bên ngoài để lấy điểm, chỉ mục hoặc volume. Có thể sao chép `.env.example` thành `.env` trên máy chủ riêng, chỉ cấu hình những dịch vụ đã đăng ký và có quyền sử dụng. Không đặt bí mật vào mã giao diện, tệp gửi cho người khác, log, ảnh hay kho mã. Khởi động lại máy chủ khi đổi cấu hình.

| Tùy chọn | Dữ liệu và phạm vi |
| --- | --- |
| `CRUX_API_KEY` | Chrome UX Report API: di động p75, cửa sổ 28 ngày. Khi URL trả 404, thử theo origin có nhãn riêng. |
| `PSI_API_KEY` | PageSpeed Insights v5: hiệu năng Lighthouse trên di động, LCP/TBT/CLS phòng thí nghiệm. Không thay TBT cho INP. |
| `WEB_RISK_API_KEY` | Google Web Risk Lookup. Có thể phát sinh chi phí theo tài khoản. |
| `GSC_PROPERTY`, `GSC_ACCESS_TOKEN` | Chỉ cho cài đặt riêng của chủ sở hữu: tài sản URL-prefix hoặc `sc-domain:example.com`, token OAuth ngắn hạn quyền `webmasters.readonly` do người vận hành cấp. URL Inspection và tối đa 250 truy vấn Search Analytics US trong 90 ngày, lùi 3 ngày. Không có luồng đăng nhập hoặc làm mới token trong giao diện. |
| `DATAFORSEO_AUTH` | Tùy chọn **tính phí**: token Basic của DataForSEO, không kèm tiền tố `Basic `. Gọi Google Ads Search Volume, Mỹ 2840, tiếng Anh, tối đa 20 cụm chính. Không phải dự báo CTR hoặc xác nhận thứ hạng. |
| `RENDER_DOM=off` | Chỉ dùng HTTP và tệp công khai, không khởi động Chromium. |

Khi bật API, URL hoặc các cụm từ được gửi tới nhà cung cấp tương ứng. **Không công khai máy chủ này cùng token hoặc tài khoản trả phí.** Bản nội bộ không có xác thực người dùng, phân quyền từng tài sản, giới hạn chi phí theo người hoặc cô lập nhiều khách hàng. Cần kiểm soát truy cập, chính sách egress và worker cô lập cấp hạ tầng trước khi vận hành công khai. Chưa triển khai lịch quét, OAuth nhiều người, theo dõi trích dẫn AI, SERP overlap, đối chiếu vector đối thủ, IndexNow hay kiểm tra backlink toàn miền.
