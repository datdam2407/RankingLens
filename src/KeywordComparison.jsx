import { useMemo, useState } from 'react'
import { Search, Upload, Download, X, ChevronRight } from 'lucide-react'
import { Dialog } from './Details'
import { ImportCSV } from './Keywords'
import { download, format } from './report'
import { siteLabel } from '../shared/compare'
import {
  keywordMatrix,
  filterMatrix,
  keywordComparisonCSV,
  topQueries,
  leaders,
  metrics,
} from '../shared/competitiveKeywords'

function stat(row, key) {
  const value = row?.[key]
  if (value == null) return '—'
  return key === 'ctr' ? `${format(value * 100, 2)}%` : format(value, 2)
}

export function KeywordComparison({ sites, setSites, visible }) {
  const [focus, setFocus] = useState(0)
  const [metric, setMetric] = useState('clicks')
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState(null)
  const [limit, setLimit] = useState(30)
  const measured = sites.filter((s) => s.queries?.length)
  const hasReports = sites.some((s) => s.report && !s.error)
  const [onPage, setOnPage] = useState(!measured.length && hasReports)
  const matrix = useMemo(() => keywordMatrix(sites, onPage), [sites, onPage])
  const mixed = new Set(measured.map((s) => s.sourceLabel)).size > 1
  const canCheck = (i) => (onPage ? sites[i].report && !sites[i].error : !!sites[i].queries?.length)
  const comparable = sites.filter((_, i) => canCheck(i)).length >= 2
  const canFilter = canCheck(focus) && comparable
  const data = useMemo(
    () => filterMatrix(matrix, { filter, metric, focus, search, onPage }),
    [matrix, filter, metric, focus, search, onPage],
  )
  function changeSource(next) {
    setOnPage(next)
    setFilter('all')
    setSearch('')
    setLimit(30)
  }
  function setRows(i, queries, sourceLabel) {
    setSites((prev) => prev.map((s, n) => (i === n ? { ...s, queries, sourceLabel } : s)))
    if (queries?.length)
      setMetric(
        queries.some((q) => q.clicks > 0)
          ? 'clicks'
          : queries.some((q) => q.position)
            ? 'position'
            : queries.some((q) => q.impressions)
              ? 'impressions'
              : 'volume',
      )
    changeSource(!queries?.length && measured.length === 1 && hasReports)
    setModal(null)
  }
  const current = modal && sites[modal.index]
  return (
    <>
      <section className="panel">
        <div className="panel-top row spread">
          <h3>Từ khóa nổi bật từng bên</h3>
          <small>
            {sites[0].demo ? 'Dữ liệu minh họa' : `${measured.length}/${sites.length} nguồn có truy vấn`}
          </small>
        </div>
        <div className="kw-sites">
          {sites.map((site, i) => {
            const top = topQueries(site.queries).slice(0, 3)
            return (
              <section key={site.url}>
                <h4>{siteLabel(site.url)}</h4>
                <p className="kw-source">{site.sourceLabel || 'Chưa có số liệu US'}</p>
                <div className="kw-shortlist">
                  {top.length ? (
                    top.map((row) => (
                      <button
                        key={row.query}
                        onClick={() => {
                          changeSource(false)
                          setSearch(row.query)
                          setMetric(row.clicks > 0 ? 'clicks' : 'position')
                        }}
                      >
                        <span>{row.query}</span>
                        <b>{row.clicks > 0 ? `${stat(row, 'clicks')} nhấp` : `#${stat(row, 'position')}`}</b>
                      </button>
                    ))
                  ) : (
                    <p>
                      {site.queries?.length
                        ? 'Chưa thấy lượt nhấp hoặc vị trí trong top 10.'
                        : 'Nhập CSV cùng kỳ để xem lượt nhấp và vị trí trung bình.'}
                    </p>
                  )}
                </div>
                {!site.demo && (
                  <div className="row source-tools">
                    <button className="text-btn" onClick={() => setModal({ type: 'csv', index: i })}>
                      <Upload size={14} />
                      Nhập CSV
                    </button>
                    {!!site.queries?.length && (
                      <button
                        className="icon-btn"
                        aria-label={`Gỡ dữ liệu ${siteLabel(site.url)}`}
                        onClick={() => setRows(i, [], '')}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                )}
              </section>
            )
          })}
        </div>
        <p className="compare-note">
          {measured.length
            ? 'Ưu tiên cụm có lượt nhấp, sau đó đến vị trí 1–10. Volume chỉ thể hiện nhu cầu tìm kiếm.'
            : 'Để xem vị trí trung bình thực tế, nhập bảng Truy vấn từ Google Search Console đã lọc theo Hoa Kỳ cho từng trang bạn có quyền xem.'}{' '}
          CSV được đối chiếu ngay trong trình duyệt, không gửi đến máy chủ.
        </p>
      </section>
      <section className="panel keyword-matrix">
        <div className="panel-top row spread">
          <h3>Bảng đối chiếu từ khóa</h3>
          <button
            className="text-btn"
            disabled={!data.length}
            onClick={() =>
              download(keywordComparisonCSV(sites, data, onPage), 'ranklens-keywords-comparison.csv')
            }
          >
            <Download size={15} /> Xuất CSV
          </button>
        </div>
        <div className="mode-toggle row">
          <button aria-pressed={!onPage} onClick={() => changeSource(false)}>
            Số liệu US
          </button>
          <button aria-pressed={onPage} onClick={() => changeSource(true)}>
            Cụm từ trên trang
          </button>
        </div>
        <div className="kw-filter row">
          <label className="search-box row">
            <Search size={15} />
            <input
              aria-label="Tìm cụm từ"
              placeholder="Tìm cụm từ…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setLimit(30)
              }}
            />
          </label>
          <select
            className="btn"
            aria-label="Website làm mốc"
            value={focus}
            onChange={(e) => {
              setFocus(+e.target.value)
              setFilter('all')
            }}
          >
            {sites.map((s, i) => (
              <option key={s.url} value={i}>
                Mốc: {siteLabel(s.url)}
              </option>
            ))}
          </select>
          <select
            className="btn"
            aria-label="Nhóm cơ hội"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setLimit(30)
            }}
          >
            <option value="all">Tất cả cụm từ</option>
            <option value="overlap" disabled={!comparable}>
              Chung ít nhất 2 bên
            </option>
            <option value="unique" disabled={!canFilter}>
              Chỉ thấy ở mốc
            </option>
            <option value="missing" disabled={!canFilter}>
              Chưa thấy ở mốc
            </option>
            {!onPage && (
              <option value="behind" disabled={!canFilter || mixed}>
                Mốc xếp sau
              </option>
            )}
          </select>
          {!onPage && (
            <select
              className="btn"
              aria-label="Chỉ số từ khóa"
              value={metric}
              onChange={(e) => setMetric(e.target.value)}
            >
              {Object.entries(metrics).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </div>
        <p className="compare-note">
          {onPage
            ? 'Trích từ Title và H1–H6, không phải bằng chứng về thứ hạng hay traffic.'
            : mixed
              ? 'Nguồn hoặc phạm vi khác nhau: không gắn nhãn bên dẫn đầu. Đối chiếu cùng thị trường và cùng kỳ trước khi kết luận.'
              : 'So sánh cùng kỳ và cùng phạm vi. Vị trí nhỏ hơn là tốt hơn. Dấu “—” là thiếu dữ liệu, không phải 0.'}{' '}
          {filter === 'missing' && 'Không thấy trong tập đã nhập không có nghĩa trang không xếp hạng.'}
        </p>
        {data.length ? (
          <>
            <div className="horizontal">
              <table>
                <thead>
                  <tr>
                    <th>Từ khóa ({data.length})</th>
                    {sites.map((s) => (
                      <th key={s.url}>{siteLabel(s.url)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.slice(0, limit).map((row) => {
                    const highlighted = onPage || mixed ? [] : leaders(row.entries, metric)
                    return (
                      <tr key={row.query}>
                        <td>
                          <button className="kw-open" onClick={() => setModal({ type: 'term', row })}>
                            {row.query}
                            <ChevronRight size={14} />
                          </button>
                        </td>
                        {row.entries.map((entry, i) => (
                          <td key={sites[i].url} className={highlighted.includes(i) ? 'leader' : ''}>
                            {onPage ? (entry?.where ?? '—') : stat(entry, metric)}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {data.length > limit && (
              <div className="panel-bottom">
                <button className="text-btn" onClick={() => setLimit(limit + 50)}>
                  Xem thêm
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="empty">
            {matrix.length
              ? 'Không có từ khóa phù hợp với bộ lọc.'
              : onPage
                ? 'Cần ít nhất một báo cáo SEO có tiêu đề để trích cụm từ.'
                : 'Chưa có dữ liệu truy vấn. Nhập CSV cho từng bên hoặc xem cụm từ trên trang.'}
          </p>
        )}
      </section>
      {visible && modal && (
        <Dialog
          close={() => setModal(null)}
          title={modal.type === 'csv' ? `Nhập CSV · ${siteLabel(current.url)}` : modal.row.query}
        >
          {modal.type === 'csv' && (
            <ImportCSV
              comparison
              report={{ url: current.url }}
              onImport={(queries, _, scope) =>
                setRows(modal.index, queries, scope === 'domain' ? 'CSV · Hostname · US' : 'CSV · URL · US')
              }
            />
          )}
          {modal.type === 'term' && (
            <div className="prose">
              {modal.row.entries.map((entry, i) => (
                <section key={sites[i].url}>
                  <h4>{siteLabel(sites[i].url)}</h4>
                  {!entry ? (
                    <p>Chưa ghi nhận trong nguồn hiện tại.</p>
                  ) : onPage ? (
                    <p>{entry.where}</p>
                  ) : (
                    <>
                      <p>
                        {sites[i].sourceLabel} {entry.observed || ''}
                      </p>
                      <dl className="rows">
                        {Object.entries(metrics).map(([k, label]) => (
                          <div key={k}>
                            <dt>{label}</dt>
                            <dd>{stat(entry, k)}</dd>
                          </div>
                        ))}
                      </dl>
                    </>
                  )}
                </section>
              ))}
            </div>
          )}
        </Dialog>
      )}
    </>
  )
}
