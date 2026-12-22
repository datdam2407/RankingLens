import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FileUp, Trash2, X, ChevronRight, History, BookOpenText } from 'lucide-react'
import { dateTime, sourceLabels, pillars, methods, statusInfo, format } from './report'

export function Dialog({ title, children, close }) {
  const ref = useRef(null)
  useEffect(() => {
    const node = ref.current
    node.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = previous
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-head row spread">
        <h2 id="dialog-title">{title}</h2>
        <button className="icon-btn" aria-label="Đóng" onClick={close}>
          <X size={21} />
        </button>
      </div>
      <div className="dialog-content">{children}</div>
    </dialog>
  )
}

function Rows({ rows }) {
  return (
    <dl className="rows">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value == null || value === '' ? 'Chưa đo' : value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Technical({ report }) {
  const {
    meta: m,
    transport: t,
    source,
    metrics: { crux, psi, gsc },
    states,
    resources,
    samples,
  } = report
  const ms = (v) => (v == null ? null : `${format(v, 0)} ms`)
  const raw = report.source === 'url'
  return (
    <div className="prose">
      <div className="note">
        <b>
          {sourceLabels[source]} · {dateTime(report.time)}
        </b>
        <p>{report.url}</p>
        {source === 'example' && (
          <p>Đây là ví dụ giả lập, không phải kết quả quét hay dữ liệu của một website thực.</p>
        )}
        {source === 'html' && (
          <p>Chỉ phân tích tệp đã nhập. Không chạy mã JavaScript hoặc gửi yêu cầu tới tên miền.</p>
        )}
      </div>
      <h4>Lập chỉ mục</h4>
      <p>
        {gsc
          ? `${gsc.coverage || gsc.verdict}${gsc.lastCrawlTime ? ' · Lần đọc gần nhất: ' + dateTime(gsc.lastCrawlTime) : ''}`
          : 'Chưa xác minh Google đã lập chỉ mục. Kiểm tra URL trong Search Console của chủ sở hữu.'}
      </p>
      <Rows
        rows={[
          ['Canonical khai báo', m.canonical || 'Không thấy'],
          ['Google chọn', gsc?.googleCanonical],
          ['X-Robots-Tag', t.robots || (raw ? 'Không thấy' : null)],
        ]}
      />
      <h4>Nội dung và thẻ HTML</h4>
      <Rows
        rows={[
          ['Title', m.title || 'Không thấy'],
          ['Meta description', m.description || 'Không thấy'],
          ['H1', m.h1?.join(' · ') || 'Không thấy'],
          ['Ngôn ngữ', m.lang || 'Không thấy'],
          ['Số từ HTML gốc', m.rawWords],
          ['Số từ sau render', m.renderedWords],
          ['Liên kết nội bộ / ngoài', `${m.internal} / ${m.external}`],
          ['Ảnh thiếu alt / tổng', `${m.missingAlt} / ${m.images}`],
          ['Loại JSON-LD', m.schema?.join(', ') || 'Không thấy'],
        ]}
      />
      {m.headings?.length > 0 && (
        <details>
          <summary>{source === 'example' ? 'H2 quan sát được' : 'Cây tiêu đề'}</summary>
          <ul>
            {m.headings.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </details>
      )}
      <h4>Phản hồi máy chủ</h4>
      <Rows
        rows={[
          ['HTTP', t.status],
          ['Giao thức', t.protocol],
          ['Chuyển hướng', t.redirects?.length ? t.redirects.join(' → ') : t.redirects?.length],
          ['TTFB tại máy quét', ms(t.ttfb)],
          [
            'HTML giải nén',
            t.bytes
              ? `${t.truncated ? '≥ ' : ''}${format(t.bytes / 1024)} KiB${raw ? ' (gồm header ước tính)' : ''}`
              : null,
          ],
          ['Nén', t.encoding || (raw ? 'Không nén' : null)],
          ['TLS', t.tls?.version],
          ['Hết hạn chứng chỉ', t.tls?.validTo ? dateTime(t.tls.validTo) : null],
        ]}
      />
      {raw && (
        <>
          <h4>Tệp gốc tên miền</h4>
          <Rows
            rows={Object.entries({
              robots: 'robots.txt',
              sitemap: 'sitemap.xml',
              llms: 'llms.txt',
              ads: 'ads.txt',
              security: 'security.txt',
            }).map(([key, name]) => {
              const file = resources[key]
              return [
                name,
                file
                  ? `${file.status} · ${file.type || 'Không rõ MIME'}${file.truncated ? ' · Đã cắt' : ''}`
                  : null,
              ]
            })}
          />
          <h4>DOM và kiểm tra khả năng tiếp cận</h4>
          <p>
            Chỉ phát lại HTML và tài nguyên mã cùng nguồn có giới hạn. Không dùng cookie. Nội dung, quảng cáo
            và trạng thái đồng ý có thể khác trình duyệt thật.
          </p>
          {!samples.desktop && !samples.mobile && (
            <div className="note">
              {report.runtime === 'netlify'
                ? 'Bản Netlify quét HTML gốc, không chạy Chromium. Các phép đo cần JavaScript, DOM hoặc axe-core được để ở trạng thái chưa đo.'
                : 'Không có bản DOM từ trình duyệt cô lập. Kết quả dựa trên HTML gốc.'}
            </div>
          )}
          <Rows
            rows={Object.entries({ desktop: 'Máy tính', mobile: 'Di động', gpc: 'Sec-GPC: 1' }).map(
              ([key, name]) => {
                const view = samples[key]
                return [
                  name,
                  view
                    ? `Title ${view.titlePx}px · Meta ${view.descriptionPx}px · ${view.jsErrors} lỗi JS${view.axe ? ' · ' + view.axe.length + ' nhóm lỗi axe' : ''}`
                    : null,
                ]
              },
            )}
          />
          {['desktop', 'mobile'].map(
            (view) =>
              samples[view]?.axe?.length > 0 && (
                <details key={view}>
                  <summary>axe-core · {view === 'desktop' ? 'Máy tính' : 'Di động'}</summary>
                  <ul>
                    {samples[view].axe.map((v) => (
                      <li key={v.id}>
                        {v.id} ({v.impact}) × {v.count} · {v.example}
                      </li>
                    ))}
                  </ul>
                </details>
              ),
          )}
        </>
      )}
      <h4>Chỉ số hiệu năng</h4>
      <Rows
        rows={[
          [
            'CrUX p75 · 28 ngày',
            crux ? (crux.level === 'url' ? 'URL · di động' : 'Tên miền · di động') : null,
          ],
          [
            'LCP / INP / CLS',
            crux ? [ms(crux.lcp), ms(crux.inp), crux.cls].map((v) => v ?? '—').join(' / ') : null,
          ],
          ['PSI · di động', psi ? `${psi.performance}/100` : null],
          [
            'Lab LCP / TBT / CLS',
            psi ? [ms(psi.lcp), ms(psi.tbt), format(psi.cls, 3)].map((v) => v ?? '—').join(' / ') : null,
          ],
        ]}
      />
      <h4>Nguồn dữ liệu bên ngoài</h4>
      <Rows
        rows={Object.entries({
          crux: 'CrUX',
          psi: 'PageSpeed Insights',
          gsc: 'Search Console',
        }).map(([k, name]) => [
          name,
          source !== 'url'
            ? 'Không gọi'
            : {
                ok: 'Có dữ liệu',
                empty: 'Không đủ dữ liệu',
                error: 'Không lấy được dữ liệu',
                off: 'Chưa kết nối',
              }[states[k]],
        ])}
      />
    </div>
  )
}

export function Scoring({ report }) {
  return (
    <div className="prose">
      <p>
        RankLens đã đánh giá{' '}
        <b>
          {report.checks.filter((c) => c.status !== 'unknown').length}/{report.checks.length}
        </b>{' '}
        tiêu chí. Điểm chỉ phản ánh phần có bằng chứng, không phải điểm do Google cấp.
      </p>
      <Rows
        rows={report.pillars.map((p, i) => [
          pillars[i][0],
          `${p.weight}% · ${report.checks.filter((c) => c.status !== 'unknown' && c.pillar === i).length}/${report.checks.filter((c) => c.pillar === i).length} đã đo`,
        ])}
      />
      <p>
        Trong từng nhóm, đạt nhận đủ điểm, cảnh báo nhận một nửa, lỗi nhận 0. Các tiêu chí quan trọng có trọng
        số cao hơn. Bỏ qua mục chưa đo và chuẩn hóa tổng trọng số của các nhóm có dữ liệu về 100.
      </p>
      <h4>Quy tắc giới hạn điểm</h4>
      <ul>
        <li>HTTP khác 200 hoặc HTML vượt 2 MiB: tối đa 40/100 ở nhóm hạ tầng.</li>
        <li>Chặn Googlebot, noindex hoặc canonical khác đích: tổng điểm tối đa 35/100.</li>
      </ul>
      <p className="note">
        Độ dài tiêu đề, độ dễ đọc và tín hiệu tin cậy là gợi ý biên tập. Đánh giá tự động không chứng nhận
        tuân thủ pháp luật, WCAG hay đảm bảo xếp hạng.
      </p>
    </div>
  )
}

export function Guide({ open }) {
  return (
    <div className="prose">
      <h4 className="row">
        <BookOpenText size={18} />
        Kiểm tra từng trang
      </h4>
      <p>
        Dán URL đầy đủ của trang chủ, bài viết hoặc trang mới vào ô kiểm tra. Mỗi lượt chỉ phân tích một URL
        và các tệp gốc liên quan, không thu thập toàn bộ website.
      </p>
      <p>Nếu trang chưa công khai, bạn có thể kiểm tra mã HTML trước khi xuất bản.</p>
      <button className="btn" onClick={() => open('upload')}>
        <FileUp size={16} />
        Nhập HTML
      </button>
      <h4>Đọc và xử lý kết quả</h4>
      <p>
        Chọn thanh điểm để lọc theo nhóm. Mở lỗi để xem bằng chứng và đề xuất. Xem “Chi tiết kỹ thuật” để phân
        biệt phản hồi HTTP, DOM và các API đã kết nối.
      </p>
      <p>
        Không có noindex không đồng nghĩa Google đã lập chỉ mục. Dùng URL Inspection của Search Console để xác
        nhận.
      </p>
      <h4>Sitemap và trạng thái index</h4>
      <p>
        Mở Sitemap, nhập địa chỉ chuẩn của website hoặc tệp XML. Các URL được nhóm theo tiêu đề, H1, mô tả và
        chủ đề. Chỉ chọn xác minh qua Google khi có quyền sử dụng Search Console. Mở “Ví dụ 200 URL” để thử mà
        không quét mạng.
      </p>
      <h4>Tra từ khóa và theo dõi Top 30</h4>
      <p>
        Trong Tra từ khóa, nhập bảng US từ các công cụ SEO hoặc tạo gợi ý cục bộ. KD SEO khác với cạnh tranh
        quảng cáo. Mở GSC &amp; Top 30 để so hai kỳ dữ liệu, xem trang giảm nhấp và cụm truy vấn cạnh tranh.
        Dữ liệu Query × Page kỳ này được ghép theo URL trên tab Sitemap. Vị trí trung bình GSC không phải thứ
        hạng trực tiếp.
      </p>
      <p>
        Để đối chiếu từ khóa riêng cho URL đang kiểm tra, chọn Xem tất cả tại phần Gợi ý từ khóa hoặc dùng nút
        bên dưới.
      </p>
      <button className="text-btn" onClick={() => open('import')}>
        Nhập dữ liệu từ khóa <ArrowRight size={15} />
      </button>
      <p className="note">
        Chỉ dùng URL công khai, không nhập đường dẫn chứa khóa truy cập. Lịch sử nằm trong bộ nhớ của thẻ này
        và mất khi tải lại. Xuất báo cáo để giữ bản sao.
      </p>
    </div>
  )
}

export function HTMLUpload({ url, onScan }) {
  const [target, setTarget] = useState(url)
  const [html, setHtml] = useState('')
  const [error, setError] = useState('')
  return (
    <form
      className="prose"
      onSubmit={(e) => {
        e.preventDefault()
        onScan(target, html)
      }}
    >
      <p>
        Kiểm tra trang mới trước khi xuất bản. Mã HTML chỉ được xử lý trong trình duyệt, không chạy script và
        không gửi nội dung đến máy chủ.
      </p>
      <label>
        URL dự kiến
        <input
          className="input"
          value={target}
          required
          onChange={(e) => setTarget(e.target.value)}
          placeholder="https://example.com/new-page/"
        />
      </label>
      <label className="file-field">
        Tệp HTML · tối đa 3 MiB
        <input
          type="file"
          accept=".html,.htm,text/html"
          onChange={async (e) => {
            const file = e.target.files[0]
            if (!file) return
            if (file.size > 3 * 1024 * 1024) {
              setError('Tệp quá lớn.')
              setHtml('')
              return
            }
            setHtml(await file.text())
            setError('')
          }}
        />
      </label>
      <label>
        Hoặc dán mã nguồn
        <textarea
          spellCheck="false"
          rows={5}
          value={html}
          onChange={(e) => {
            setHtml(e.target.value)
            setError('')
          }}
          placeholder="<!doctype html>…"
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary" type="submit" disabled={!html.trim() || !target.trim()}>
        Phân tích HTML <ArrowRight size={16} />
      </button>
    </form>
  )
}

export function HistoryList({ items, restore, remove }) {
  return (
    <div className="prose">
      <p>Chỉ lưu trong thẻ hiện tại. Tải lại trang sẽ xóa lịch sử này.</p>
      {!items.length && (
        <div className="empty">
          <History size={28} />
          <p>Chưa có lượt kiểm tra. Phân tích một URL hoặc nhập tệp HTML để bắt đầu.</p>
        </div>
      )}
      {items.map((r) => (
        <div key={r.time} className="row history-item">
          <button onClick={() => restore(r)}>
            <strong>{r.score ?? '—'}</strong>
            <span>
              {r.url}
              <small>
                {sourceLabels[r.source]} · {dateTime(r.time)}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
          <button className="icon-btn" aria-label={`Xóa ${r.url}`} onClick={() => remove(r.time)}>
            <Trash2 size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}

export function Printable({ report }) {
  return (
    <article className="print-only">
      <h2>
        RankLens · {report.score ?? '—'}/100 · {sourceLabels[report.source]}
      </h2>
      <p>
        {report.url} · {dateTime(report.time)}
      </p>
      <p>Điểm tham khảo trên các mục đã đo, không xác nhận thứ hạng, chỉ mục hay tuân thủ pháp luật.</p>
      {report.gates.map((g) => (
        <p key={g}>{g}</p>
      ))}
      {report.pillars.map((p, i) => (
        <section key={i}>
          <h3>
            {pillars[i][0]} · {p.score ?? '—'}/100 ({p.weight}%)
          </h3>
          {report.checks
            .filter((c) => c.pillar === i)
            .map((c) => (
              <div key={c.id}>
                <b>
                  {statusInfo[c.status][0]} · {c.title}
                </b>{' '}
                ({methods[c.method]})<p>{c.evidence}</p>
                {c.fix && <p>{c.fix}</p>}
              </div>
            ))}
        </section>
      ))}
      <h3>Đề xuất từ khóa US · Không phải thứ hạng</h3>
      {report.groups.map((g) => (
        <div key={g.primary}>
          <b>
            {g.primary} · {g.priority}
          </b>
          <p>{g.secondary.join(' · ')}</p>
          <p>{g.action}</p>
          <p>{g.angle}</p>
        </div>
      ))}
    </article>
  )
}
