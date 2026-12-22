# RankLens – SEO từng trang, sitemap, nghiên cứu từ khóa và hiệu suất Google US

## Bản cá nhân trên Netlify

Quét URL, so sánh, đọc sitemap, tạo ý tưởng và phân tích tệp không cần đăng ký dịch vụ tra cứu. Không sử dụng mô hình AI. Netlify vẫn áp dụng hạn mức riêng của gói hosting; tránh chạy lại các lượt quét lớn không cần thiết.

1. Trong Netlify, kết nối repo GitHub này với **production branch `main`**. Base directory là gốc repo. Cấu hình `netlify.toml` đặt Build command `npm run build`, Publish directory `dist`, Functions directory `netlify/functions`, Node 22. Không chạy `npm start` trong build của Netlify. **Chỉ kéo thả thư mục `dist` không triển khai được API.**
2. Nếu trang đang nối với repo, đợi bản deploy từ commit mới hoàn tất; nếu chưa tự chạy, dùng **Deploys → Trigger deploy**. Trong thông tin của deploy phải có Function `ranklens`. Không cấu hình proxy khác chiếm `/api/*`.
3. Mở biểu tượng máy chủ cạnh Lịch sử trên thanh trên cùng. Phải hiện **Đã kết nối · Netlify Functions**. Đường dẫn `/api/health` trên chính miền Netlify trả JSON với `app: RankLens`, `runtime: netlify`, `version: 2`. Nếu thấy HTML hoặc 404, kiểm tra branch, base directory, Functions và log deploy trước khi quét lại.
4. Mặc định ai có URL ứng dụng đều có thể yêu cầu quét website công khai. **Dùng riêng:** đặt `RANKLENS_PASSWORD` dài và ngẫu nhiên ở Site configuration → Environment variables (phạm vi Functions), sau đó deploy lại. Dùng biểu tượng máy chủ để nhập mật khẩu trước khi quét. Không dùng tiền tố `VITE_`, không nhập bí mật vào chat hoặc Git. Mật khẩu chỉ ở bộ nhớ thẻ, bảo vệ API chứ không ẩn giao diện tĩnh. Không cấu hình mật khẩu thì chức năng đọc dữ liệu GSC riêng và các khóa Google trên Netlify sẽ không được sử dụng.
5. Chọn **Kiểm tra SEO** hoặc **So sánh** để đọc HTML thật và các tệp gốc. Netlify không khởi động Playwright, không yêu cầu tải Chromium. Các phép đo DOM/axe cần chạy bản Node riêng. Chọn **Sitemap** để quét lô. Giữ thẻ mở: trình duyệt điều phối từng tệp XML và các nhóm tối đa 8 URL, tự tiếp tục đến giới hạn chọn. Không lưu lịch sử lên Netlify. Các nguồn chặn trình thu thập hoặc yêu cầu xác minh sẽ được báo riêng; không tìm cách vượt chặn.

**Không cấu hình dịch vụ trả phí.** Theo dõi website của bạn bằng CSV/TSV miễn phí từ Search Console. Có thể cấu hình API GSC chỉ đọc như phần cuối, nhưng không cần cho việc quét URL. Chỉ kết luận Google đã index khi có quyền và kết quả URL Inspection. RankLens không bịa lượt tìm, CPC, độ khó hay thứ hạng đối thủ khi không có dữ liệu.

## Quy trình phân tích website

1. Mở **GSC & Top 30**, nhập CSV/TSV kỳ này, tùy chọn thêm kỳ trước. Dùng dữ liệu đã lọc theo Hoa Kỳ, cùng loại tìm kiếm và độ dài thời gian. Bảng `Query,Page,Clicks,Impressions,CTR,Position,Country` cho phép so sánh theo từng cặp truy vấn × URL. Cũng có thể nhập bảng chỉ có truy vấn hoặc chỉ có trang; không thể suy ra cặp truy vấn × URL bằng cách nối hai bảng tổng hợp độc lập.
2. Mở **Sitemap**, nhập URL chuẩn của website hoặc sitemap XML (đúng giao thức, www, cổng). Đặt giới hạn 200, 500 (mặc định) hoặc 1.000. Chỉ quét website công khai mà bạn có quyền kiểm tra. **Ví dụ 200 URL** dùng dữ liệu giả lập và không tiêu tốn hạn mức.
3. Bảng URL hiển thị điểm HTML, trạng thái Google, cụm từ chính, các lần nhấp và việc cần làm. Mở URL để xem dấu hiệu, điểm mạnh, trang trùng Title/H1/mô tả và những truy vấn đang mang lại traffic. Dữ liệu hiện tại từ tab **GSC & Top 30** có cột Page được ghép cục bộ theo URL (bỏ fragment và một số tham số theo dõi). Không dùng từ khóa thiếu trang để suy luận URL. Ví dụ giả lập không được ghép với dữ liệu thật.
4. Trong **Từ khóa giữa các trang**, phân biệt cụm chủ đề trùng trên HTML với truy vấn có nhấp hoặc hiển thị ở nhiều URL. Đây là gợi ý điều tra cạnh tranh nội bộ, không phải chỉ định gộp trang. Ngưỡng sàng lọc: top 10 có nhấp; cơ hội tại vị trí trung bình 5–20 và ít nhất 50 lượt hiển thị. So sánh cùng phạm vi dữ liệu. CSV xuất theo bộ lọc hiện tại.
5. Trong **Tra từ khóa**, nhập từ khóa công khai để tạo ý tưởng bằng quy tắc, hoặc nhập bảng gốc để xem số liệu. Không có bộ sinh ngôn ngữ hoặc API AI. Chỉ sử dụng dữ liệu bạn có quyền quản lý. Gỡ dữ liệu hoặc tải lại để xóa phiên.

### Sitemap và kiểm tra chỉ mục

- Phát hiện từ `Sitemap:` trong robots.txt, `/sitemap.xml` và đường dẫn XML chỉ định; duyệt nhiều tệp và sitemap index cùng nguồn, kể cả XML gzip. Loại vòng lặp, URL trùng, URL khác nguồn và một số tham số nhạy cảm. Không gửi URL bất kỳ trong tệp nhập lên mạng. Việc quét không bao phủ trang không được khai báo trong sitemap, sitemap khác nguồn hay trang cần đăng nhập.
- Tối đa 100 sitemap, 5 MiB/tệp, 40 MiB XML mỗi lượt, 50.000 mục mỗi XML. Tối đa 1.000 trang mỗi lượt, 3 MiB HTML/trang, ngân sách HTML 250 MiB và 20 phút. Bản Node có một tác vụ cùng lúc; Netlify xử lý lần lượt từng lô, tối đa 2 trang song song, cách tối thiểu 450 ms giữa hai lần bắt đầu đọc trang. Bỏ qua từng tài nguyên không đọc được; dừng khi gặp yêu cầu xác minh hoặc HTTP 429/503. Xem phần **Tệp sitemap** và cảnh báo để biết phần chưa quét. Giữ thẻ trình duyệt mở; dừng giữa chừng vẫn xem được phần đã nhận.
- Quét lô dùng HTML nguồn và tín hiệu HTTP, không mở Chromium hoặc gọi PSI cho cả nghìn trang. Điểm HTML dựa trên các kiểm tra có dữ liệu, không so trực tiếp với báo cáo đơn có DOM. Bản ngoại tuyến nhận XML cùng các HTML đã lưu; chọn cả tệp XML con khi nhập sitemap index. Ghép tệp HTML theo canonical cùng nguồn hoặc tên tệp. Nếu chỉ có danh sách XML thì chưa có điểm nội dung, không có xác nhận index.
- Chỉ khi bật **Xác minh Google index qua GSC** cho thuộc tính có quyền mới gọi URL Inspection (mỗi URL một yêu cầu, phụ thuộc hạn mức). PASS → đã index, NEUTRAL/FAIL → chưa index; không đủ dữ liệu, lỗi, hết quota hoặc không có quyền → chưa xác minh. Google phản ánh bản ghi của chỉ mục tại thời điểm đo. Không xem HTTP 200, robots, canonical, sitemap, lượt nhấp hoặc không có `noindex` là xác nhận index; không gửi lệnh yêu cầu lập chỉ mục.

### Tra cứu và theo dõi từ khóa

- Tra cứu cục bộ qua cột Keyword/Query, Volume, CPC, KD, Intent, Clicks, Impressions, CTR, Position. Có bộ lọc, sắp xếp, đường xu hướng, nhãn nguồn theo chỉ số và xuất CSV. Nhập tối đa 10 tệp CSV/TSV (tổng 5 MB, 20.000 từ khóa). Hỗ trợ nhiều tên cột tiếng Anh/Việt; chuẩn hóa dữ liệu khi định dạng xuất khác mẫu. Không suy ra KD SEO từ mức cạnh tranh quảng cáo, không coi chỉ số 0–100 của Trends là volume tháng, không so sánh KD khác nhà cung cấp mà bỏ qua phương pháp đo.
- Nguồn tham khảo: Google Trends và Search Console. Có thể nhập dữ liệu có sẵn từ nhiều công cụ qua CSV/TSV. Không gọi API để mua số liệu. Thị trường US, CPC USD. Chỉ số khuyết để trống, không phải 0.
- **Search Console**: so sánh kỳ hiện tại và kỳ trước theo lượt nhấp, hiển thị, CTR và vị trí; nhận diện URL giảm nhấp, truy vấn có nhiều URL và tăng/giảm thứ hạng. Số liệu ở cấp Query × Page có thể thiếu truy vấn ẩn danh hoặc dữ liệu ngoài giới hạn. Không mặc định URL biến mất là mất toàn bộ traffic. Lọc Top 30 tại đây dựa trên vị trí **trung bình**, không phải SERP trực tiếp.
- **Top 30 · bản lưu**: nhập hai kỳ bằng CSV/TSV với ba cột `Query,Rank,URL` hoặc bản lưu JSON trước đây. Chỉ so sánh kết quả tự nhiên Mỹ cùng điều kiện tìm kiếm. Đây là đối chiếu dữ liệu bạn có, không truy vấn tự động Google. Dùng Top 30 · vị trí TB trong Search Console để theo dõi website của mình.

## So sánh 2–6 website

- Mở **So sánh**. Dán danh sách vào ô đầu (mỗi URL một dòng hoặc ngăn bởi `vs`), hoặc thêm từng bên. Ví dụ giả lập: `https://orbit.example/ vs http://lunar.example/ vs https://zenith.example/`. Các miền `.example` không phải trang thật: bấm **Xem ví dụ** để trải nghiệm bằng dữ liệu giả lập, không gửi yêu cầu ra mạng.
- **So sánh SEO** kiểm tra tối đa hai URL đồng thời. Với bản ngoại tuyến, chọn HTML riêng cho từng trang hoặc dùng báo cáo trong Lịch sử. Thay đổi URL sẽ gỡ báo cáo cũ khỏi dòng tương ứng. Nếu chỉ có tệp truy vấn, chọn **Chỉ so từ khóa US** mà không cần quét web.
- Bảng chỉ chấm trên **giao của các tiêu chí có kết quả** ở các trang hợp lệ, vẫn áp dụng giới hạn điểm nếu có lỗi nghiêm trọng. Số trong ngoặc là số tiêu chí chung từng nhóm. Đọc điểm kiểm tra riêng bên dưới để biết khác biệt do phạm vi. Bỏ qua trang lỗi hoặc trùng URL đích và thông báo riêng. Không suy ra chất lượng toàn tên miền từ trang chủ.
- Chọn trang trong **Điểm mạnh & việc cần làm** để xem các tiêu chí đạt mà ít nhất một bên chưa đạt và ngược lại. Mở từng dòng xem bằng chứng và cách xử lý. Bấm tên cột để mở báo cáo đơn. Xuất CSV riêng cho SEO và từ khóa. Bản xuất có thể chứa dữ liệu riêng tư: chỉ lưu ở nơi được phép.

### Đối chiếu từ khóa

- **Cụm từ trên trang** đọc từ tiêu đề và H1–H6. Không coi xuất hiện trên trang là hiệu quả tìm kiếm. **Số liệu US** chỉ hiện khi có dữ liệu thực nhập, báo cáo trong phiên hoặc dữ liệu Search Console của chủ sở hữu; ví dụ giả lập luôn có nhãn riêng.
- Nhập CSV/TSV theo từng bên, chọn cấp URL hoặc hostname. Dùng các cột `Query`, `Clicks`, `Impressions`, `CTR`, `Position`, `Country`, `Page` hoặc `Keyword`, `Rank`, `Volume`. Chọn cùng kỳ, quốc gia, thiết bị, phạm vi và cùng cách đo. Khi gộp cả hostname, số nhấp và hiển thị được cộng, CTR và vị trí tính theo hiển thị nếu đủ dữ liệu. Không trộn các kỳ trùng lặp. Nếu tệp không có Country/Page, phải lọc thủ công trước. Chỉ nhập dữ liệu được phép sử dụng.
- Đổi **Mốc** để lọc truy vấn chung, chỉ thấy ở mốc, chưa thấy ở mốc và mốc xếp sau. Không thấy truy vấn trong một bản xuất không có nghĩa website không xếp hạng. Danh sách nổi bật ưu tiên lượt nhấp, sau đó hạng 1–10. Thứ hạng thấp về số tốt hơn; volume là nhu cầu tìm kiếm, không phản ánh traffic website. Không gán lượt nhấp giả cho đối thủ.

### Quyền riêng tư

Không dùng mô hình AI hay dịch vụ LLM để xử lý dữ liệu khách hàng. Mã đọc HTML, CSV, so khớp và chấm điểm theo quy tắc. HTML và CSV nhập thủ công ở giao diện chỉ xử lý trong trình duyệt. Không có analytics, không lưu lịch sử vào cơ sở dữ liệu. Chọn **Xóa phiên** để bỏ bảng so sánh hoặc tải lại để xóa cả lịch sử. Đừng đưa tệp, bản xuất, token hoặc ảnh chụp của khách hàng vào Git, phiếu hỗ trợ hay lời nhắc AI.

Luồng so sánh chỉ gửi URL công khai tới máy chủ RankLens để đọc trang, tệp công khai liên quan và các đích chuyển hướng; không tự gọi các nhà cung cấp đo ngoài. Không nhập URL có dữ liệu cá nhân, phiên đăng nhập hoặc tham số bí mật.

## Giới thiệu

Ứng dụng tiếng Việt dùng React, Vite và Node.js. Dùng cho cá nhân hoặc môi trường nội bộ. Không có tài khoản người dùng, cơ sở dữ liệu, tác vụ chạy định kỳ hay cơ chế tự đổi nội dung website được kiểm tra.

## Chạy ứng dụng

**Không cần cài đặt để kiểm tra tệp:** giải nén bộ bàn giao và mở `RankLens-Offline.html` bằng trình duyệt hiện đại, chọn **Nhập HTML**. Chế độ này dành cho HTML, XML, CSV, TSV và bản lưu SERP có sẵn, không kết nối mạng để đọc URL. Từ mã nguồn có thể tạo lại tệp này bằng `npm run offline`.

**Chạy máy chủ Node riêng (không cần khi dùng Netlify):**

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
4. **Gợi ý từ khóa**: bấm **Xem tất cả** trong báo cáo kiểm tra đơn và mở nhóm để xem từ khóa phụ, câu hỏi tiếng Anh, vị trí chèn, nội dung khác biệt và gợi ý theo kênh. Gợi ý dựa vào chủ đề, không phải số lượng tìm kiếm hoặc dữ liệu top 10. Các trang tiếng Anh có tiêu đề và H1 rõ ràng cho kết quả phù hợp nhất. Hãy xem xét các nhóm như các phần trên cùng một trang, không tạo hàng loạt trang gần giống nhau.
5. **Nhập CSV từ khóa**: xuất truy vấn Search Console hoặc Bing Webmaster Tools, lọc đúng quốc gia Hoa Kỳ, đúng URL và kỳ báo cáo. Nhập tệp UTF-8 hoặc dán bảng dữ liệu, gồm cột `Top queries`, `Grounding queries`, `Query` hoặc `Keyword`. Các cột tùy chọn: `Country`, `Page`, `Clicks`, `Impressions`, `CTR`, `Position`, `Volume`. Khi có hai cột Country và Page, ứng dụng lọc lại US và URL, đồng thời báo khi có nhiều URL cùng miền cho một truy vấn. Khi không có hai cột này, bạn chịu trách nhiệm lọc trước. Không nhầm impressions với lượt tìm kiếm hàng tháng. Ô trống là chưa biết, không phải 0.
6. **Xuất báo cáo**: bảng kiểm CSV, từ khóa CSV 14 cột, JSON hoặc bản in. Lịch sử tối đa 15 báo cáo trong bộ nhớ thẻ hiện tại, không lưu khi tải lại. Kết quả không thay đổi website gốc.

## Cách tính điểm và giới hạn

- Tám trọng số lần lượt 20/20/18/12/10/8/7/5. Mỗi nhóm dùng tỷ lệ điểm có trọng số của các kiểm tra có kết luận: đạt 100%, cảnh báo 50%, lỗi 0%. Loại trừ mục chưa đo; nếu cả nhóm chưa đo, tổng được chuẩn hóa theo các nhóm còn lại. Luôn đọc số mục có dữ liệu cùng điểm. Mức 100/100 trong một nhóm không xác nhận tất cả yêu cầu đã đạt.
- HTTP không phải 200 hoặc HTML trên 2 MiB: giới hạn nhóm hạ tầng 40/100. `noindex`, chặn Googlebot hoặc sai canonical: giới hạn toàn trang 35/100. Đây là quy tắc nội bộ; không phải công thức xếp hạng của Google. Việc Google có thể thu thập trang không có nghĩa URL đã được lập chỉ mục.
- Chế độ **Kiểm tra SEO** phân tích một trang công khai. Dùng **Sitemap** để quét nhiều URL. Máy chủ xác minh URL và địa chỉ công khai, xét robots.txt, có giới hạn chuyển hướng và kích thước. Không giả mạo bot, không thử vượt xác minh, không kiểm tra quyền truy cập WAF bằng giả lập danh tính. Kiểm tra bot là đối chiếu quy tắc robots. Luồng đơn chỉ đọc tệp gốc cùng nguồn; không dò các liên kết ngoài sitemap. Giới hạn HTML 3 MiB, sitemap 5 MiB, robots 500 KiB. Dung lượng header tính gần đúng. Giao thức là phiên đã thương lượng, không phải phép thử tất cả cấu hình máy chủ.
- Trên bản Node, sau khi có phản hồi công khai, các nhánh Playwright, tệp gốc và dịch vụ đo chạy song song. Trình duyệt phát lại trang đã tải và tối đa 24 tài nguyên mã cùng nguồn có giới hạn, không dùng phiên đăng nhập, chặn điều hướng khác. Kết quả DOM, GPC, axe-core và lỗi JS chỉ mang tính sàng lọc. Trang dùng tài nguyên khác miền, quảng cáo, lazy load, API cần phiên hoặc vị trí địa lý có thể hiển thị khác. Không giả định kết quả phản ánh IP tại Mỹ. Không xác nhận tuân thủ WCAG, luật Mỹ, hoặc tính đúng đắn của nội dung chỉ từ quét tự động.

## Nguồn số liệu tùy chọn

Mặc định không gọi nhà cung cấp bên ngoài để lấy điểm, chỉ mục hoặc volume. Có thể sao chép `.env.example` thành `.env` trên máy chủ riêng, chỉ cấu hình những dịch vụ đã đăng ký và có quyền sử dụng. Không đặt bí mật vào mã giao diện, tệp gửi cho người khác, log, ảnh hay kho mã. Khởi động lại máy chủ khi đổi cấu hình.

| Tùy chọn | Dữ liệu và phạm vi |
| --- | --- |
| `CRUX_API_KEY` | Chrome UX Report API: di động p75, cửa sổ 28 ngày. Khi URL trả 404, thử theo origin có nhãn riêng. |
| `PSI_API_KEY` | PageSpeed Insights v5: hiệu năng Lighthouse trên di động, LCP/TBT/CLS phòng thí nghiệm. Không thay TBT cho INP. |
| `GSC_PROPERTY`, `GSC_ACCESS_TOKEN` | Chỉ cho cài đặt riêng của chủ sở hữu: tài sản URL-prefix hoặc `sc-domain:example.com`, token OAuth ngắn hạn quyền `webmasters.readonly` do người vận hành cấp. URL Inspection và tối đa 250 truy vấn Search Analytics US trong 90 ngày, lùi 3 ngày. Không có luồng đăng nhập hoặc làm mới token trong giao diện. |
| `ENABLE_GSC_REPORTS=true` | Chỉ dùng với hai biến GSC trên. Mở URL Inspection theo yêu cầu trong sitemap và báo cáo Google Search Analytics US hai kỳ 28 ngày (giờ Pacific, lùi 3 ngày, tối đa 50.000 dòng/kỳ). |
| `RENDER_DOM=off` | Chỉ dùng HTTP và tệp công khai, không khởi động Chromium. |

Khi chạy Node riêng có khóa Google, máy chủ chỉ lắng nghe trên 127.0.0.1. Không mở máy chủ riêng qua proxy công cộng. Trên Netlify các tích hợp quản trị chỉ sử dụng khi API được bảo vệ bằng `RANKLENS_PASSWORD`. Không dùng chung token hoặc dữ liệu của người khác. Tệp nhập và bảng dán chỉ xử lý trong trình duyệt.
