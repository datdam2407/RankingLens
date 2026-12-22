import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ChartColumn,
  ChevronRight,
  CircleHelp,
  Download,
  FileUp,
  Globe2,
  ListFilter,
  LoaderCircle,
  ScanLine,
  Search,
  Trash2,
} from 'lucide-react'
import { Dialog } from './Details'
import { localScan, remoteScan, sampleScan } from './siteJobs'
import {
  crossPages,
  groupTraffic,
  siteCSV,
  topicCSV,
  duplicateCSV,
  statusLabel,
  blockerLabels,
  nextAction,
} from '../shared/siteAnalysis'
import { download, format } from './report'
import './SiteAudit.css'

const tabs = {
  pages: 'Từng URL',
  topics: 'Từ khóa giữa các trang',
  repeated: 'Nội dung trùng',
  maps: 'Tệp sitemap',
}
const pageOptions = {
  all: 'Tất cả URL',
  indexed: 'Đã index',
  excluded: 'Chưa index',
  unknown: 'Chưa xác minh',
  blockers: 'Trở ngại kỹ thuật',
  errors: 'Lỗi tải / thiếu HTML',
  duplicates: 'Có trùng lặp',
  weak: 'Điểm dưới 60',
  strong: 'Điểm từ 80',
  joined: 'Khớp dữ liệu GSC',
}
const topicOptions = {
  all: 'Mọi chủ đề',
  competing: 'Nhiều URL có hiển thị',
  overlap: 'Trùng chủ đề HTML',
  strong: 'Top 10 có nhấp',
  potential: 'Cơ hội vị trí 5–20',
}
const defaultData = () => ({ pages: [], maps: [], count: 0, summary: {}, finished: false })
const size = 25
function path(value) {
  try {
    const url = new URL(value)
    return url.pathname + url.search
  } catch {
    return value
  }
}
function indexStatus(row) {
  return row.inspection?.status ?? 'unknown'
}
function Label({ row }) {
  const status = indexStatus(row)
  return (
    <span className={`tag ${{ unknown: 'unknown', indexed: 'pass', excluded: 'warn' }[status]}`}>
      {statusLabel[status]}
    </span>
  )
}
function pageMatches(row, filter) {
  switch (filter) {
    case 'all':
      return true
    case 'errors':
      return row.error || row.unread
    case 'blockers':
      return row.blockers?.length
    case 'duplicates':
      return row.duplicates.length
    case 'weak':
      return row.score != null && row.score < 60
    case 'strong':
      return row.score >= 80
    case 'joined':
      return !!row.search
    default:
      return indexStatus(row) === filter
  }
}
function topicMatches(row, filter) {
  return (
    filter === 'all' ||
    (filter === 'competing' && row.owners.length > 1) ||
    (filter === 'overlap' && row.html.length > 1) ||
    (filter === 'potential' && row.potential) ||
    (filter === 'strong' && row.strong)
  )
}
function RowDetail({ row, rows, view }) {
  return (
    <div className="prose sa-detail">
      <b>{row.url}</b>
      <div className="note">
        <div>
          <Label row={row} />
        </div>
        {row.inspection?.coverage ||
          row.inspection?.error ||
          'Chưa nhận được kết luận URL Inspection từ Google.'}
        {row.inspection?.lastCrawl && <p>Lần thu thập: {row.inspection.lastCrawl}</p>}
        {row.inspection?.googleCanonical && <p>Canonical Google: {row.inspection.googleCanonical}</p>}
      </div>
      <dl className="rows">
        {[
          ['Sitemap', row.map],
          ['Lastmod', row.lastmod],
          ['URL sau chuyển hướng', row.finalUrl],
          ['HTTP', row.http],
          ['Điểm HTML', row.score],
          ['Tiêu chí đã đo', row.measured],
          ['Từ trong nội dung chính', row.words],
          ['Title', row.title],
          ['H1', row.h1],
          ['Meta description', row.description],
          ['Canonical', row.canonical],
          ['Cụm chủ đề', row.topics?.join(' · ')],
          ['Lượt nhấp US', row.search?.clicks],
          ['Hiển thị US', row.search?.impressions],
          ['Vị trí trung bình', format(row.search?.position)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value == null || value === '' ? '—' : value}</dd>
          </div>
        ))}
      </dl>
      {row.error && <p className="form-error">{row.error}</p>}
      {row.gates?.map((g) => (
        <p key={g} className="form-error">
          {g}
        </p>
      ))}
      {row.duplicates.length > 0 && (
        <>
          <h4>Đối chiếu nội dung</h4>
          {row.duplicates.map((g) => (
            <details key={g.label}>
              <summary>
                Trùng {g.label} với {g.members.length - 1} URL
              </summary>
              {g.members
                .filter((i) => i !== row.key)
                .map((i) => (
                  <button className="sa-url" key={i} onClick={() => view(rows[i])}>
                    {path(rows[i].url)}
                  </button>
                ))}
            </details>
          ))}
        </>
      )}
      {!!row.search?.queries.length && (
        <>
          <h4>Truy vấn US nổi bật</h4>
          {row.search.queries.slice(0, 10).map((q) => (
            <p key={q.query}>
              <b>{q.query}</b> · {format(q.clicks)} nhấp · Vị trí {format(q.position)}
            </p>
          ))}
        </>
      )}
      {!!row.strengths?.length && (
        <>
          <h4>Điểm mạnh</h4>
          <ul>
            {row.strengths.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </>
      )}
      {!!row.issues?.length && (
        <>
          <h4>Ưu tiên cải thiện</h4>
          {row.issues.map((issue, i) => (
            <p key={i}>
              <b>{issue.title}.</b> {issue.fix}
            </p>
          ))}
        </>
      )}
    </div>
  )
}
function TopicDetail({ topic, view, rows }) {
  return (
    <div className="prose">
      <p className="note">
        {topic.assessment} · {topic.owners.length} URL có số liệu tìm kiếm · {topic.html.length} trang chứa
        chủ đề.
      </p>
      <p>
        {topic.owners.length > 1
          ? 'Đối chiếu mục đích của các trang. Nếu cùng trả lời một nhu cầu, cân nhắc chọn URL chính và củng cố liên kết nội bộ. Nhiều URL có hiển thị chưa đủ để kết luận ăn thịt từ khóa.'
          : topic.potential
            ? 'Đánh giá lại nội dung, đoạn trích và liên kết tới trang đang có hiển thị ở vị trí 5–20.'
            : 'Chủ đề HTML là gợi ý. Không suy ra lượt tìm kiếm hoặc thứ hạng từ tần suất xuất hiện.'}
      </p>
      {topic.urls.map((url) => {
        const q = topic.measured.find((item) => item.url === url)
        return (
          <section key={url}>
            <button className="sa-url" onClick={() => view(rows.find((r) => r.url === url))}>
              {url} <ChevronRight size={14} />
            </button>
            <p>
              {q
                ? `${format(q.clicks)} nhấp · ${format(q.impressions)} hiển thị · CTR ${q.ctr == null ? '—' : format(q.ctr * 100, 2) + '%'} · Vị trí ${format(q.position)}`
                : 'Chỉ thấy trong nội dung'}
            </p>
          </section>
        )
      })}
    </div>
  )
}
function PageTable({ rows, view }) {
  return (
    <table>
      <thead>
        <tr>
          <th>URL / Title</th>
          <th>Điểm</th>
          <th>Google index</th>
          <th>Chủ đề / truy vấn</th>
          <th>Nhấp US</th>
          <th>Ưu tiên xử lý</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.url}>
            <td>
              <button className="sa-url" title={r.url} onClick={() => view(r)}>
                {path(r.url)}
              </button>
              <small>{r.title || r.error || (r.unread ? 'Chỉ có trong XML' : '—')}</small>
            </td>
            <td>
              <b
                className={
                  r.score == null ? 'muted' : r.score >= 80 ? 'sa-good' : r.score < 60 ? 'sa-bad' : ''
                }
              >
                {r.score ?? '—'}
              </b>
            </td>
            <td>
              <Label row={r} />
            </td>
            <td>
              {r.primary || '—'}
              <small>{r.search?.queries?.[0]?.query}</small>
            </td>
            <td>{format(r.search?.clicks)}</td>
            <td>
              <button className="sa-more" onClick={() => view(r)}>
                {r.blockers?.length ? r.blockers.map((b) => blockerLabels[b]).join(', ') : nextAction(r)}
                <ChevronRight size={15} />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function Results({ data, gsc, goPerformance }) {
  const [tab, setTab] = useState('pages')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('default')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState(null)
  const traffic = useMemo(() => groupTraffic(data.search ?? gsc), [data.search, gsc])
  const { rows, duplicates, keywords } = useMemo(() => crossPages(data.pages, traffic), [data.pages, traffic])
  const counts = {
    pages: rows.length,
    repeated: duplicates.length,
    topics: keywords.length,
    maps: data.maps.length,
  }
  const joined = rows.filter((r) => r.search).length
  const stats = [
    ['all', 'URL trong bảng'],
    ['indexed', 'Đã index'],
    ['excluded', 'Chưa index'],
    ['unknown', 'Chưa xác minh'],
    ['blockers', 'Trở ngại kỹ thuật'],
  ]
  const options = tab === 'pages' ? pageOptions : tab === 'topics' ? topicOptions : null
  const needle = query.toLowerCase().trim()
  const match = (text) => !needle || text?.toLowerCase().includes(needle)
  let filtered
  if (tab === 'pages') {
    filtered = rows.filter(
      (r) => pageMatches(r, filter) && [r.url, r.title, r.primary, r.h1, ...(r.topics || [])].some(match),
    )
    if (sort === 'low') filtered.sort((a, b) => (a.score ?? 101) - (b.score ?? 101))
    if (sort === 'high') filtered.sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
    if (sort === 'traffic') filtered.sort((a, b) => (b.search?.clicks ?? -1) - (a.search?.clicks ?? -1))
  } else if (tab === 'topics') filtered = keywords.filter((r) => topicMatches(r, filter) && match(r.term))
  else if (tab === 'maps') filtered = data.maps.filter((r) => match(r.url))
  else filtered = duplicates.filter((g) => match(g.text) || match(g.label))
  const total = Math.max(1, Math.ceil(filtered.length / size))
  const offset = Math.min(page, total - 1) * size
  const visible = filtered.slice(offset, offset + size)
  function changeTab(t, mode = 'all') {
    setTab(t)
    setFilter(mode)
    setPage(0)
    setQuery('')
    setSort('default')
  }
  function exportTable() {
    const content =
      tab === 'pages'
        ? siteCSV(filtered, data.source)
        : tab === 'topics'
          ? topicCSV(filtered, data.source)
          : duplicateCSV(filtered, rows, data.source)
    download(content, `ranklens-${tab}-${data.search ? 'demo' : 'site'}.csv`)
  }
  const view = (row) => setSelected({ row })
  return (
    <>
      <div className="sa-stat panel">
        {stats.map(([value, label]) => (
          <button
            key={value}
            onClick={() => changeTab('pages', value)}
            aria-pressed={tab === 'pages' && filter === value}
          >
            <span>{label}</span>
            <b>{rows.filter((r) => pageMatches(r, value)).length}</b>
          </button>
        ))}
      </div>
      <section className="sa-report panel">
        <div className="sa-tabs">
          {Object.entries(tabs).map(([key, label]) => (
            <button aria-pressed={tab === key} key={key} onClick={() => changeTab(key)}>
              {label} <span>{counts[key]}</span>
            </button>
          ))}
        </div>
        <div className="sa-controls row">
          <label className="search-box row">
            <Search size={16} />
            <input
              aria-label="Tìm trong bảng"
              value={query}
              onChange={(e) => {
                setPage(0)
                setQuery(e.target.value)
              }}
              placeholder={tab === 'pages' ? 'URL, tiêu đề, chủ đề…' : 'Tìm trong bảng…'}
            />
          </label>
          {options && (
            <select
              className="btn"
              aria-label="Lọc bảng"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                setPage(0)
              }}
            >
              {Object.entries(options).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
          {tab === 'pages' && (
            <select
              className="btn"
              value={sort}
              aria-label="Sắp xếp trang"
              onChange={(e) => {
                setSort(e.target.value)
                setPage(0)
              }}
            >
              <option value="default">Thứ tự quét</option>
              <option value="low">Điểm thấp trước</option>
              <option value="high">Điểm cao trước</option>
              <option value="traffic">Nhiều nhấp trước</option>
            </select>
          )}
          {tab !== 'maps' && (
            <button className="text-btn" disabled={!filtered.length} onClick={exportTable}>
              <Download size={15} />
              Xuất CSV
            </button>
          )}
        </div>
        <div className="sa-tip">
          {tab === 'pages'
            ? 'Điểm dựa trên HTML và số liệu đã đo. HTTP 200, sitemap và lượt nhấp không phải xác nhận index của Google.'
            : tab === 'topics'
              ? 'Top 10: có nhấp và vị trí TB ≤ 10. Cơ hội: ít nhất 50 hiển thị, vị trí 5–20. Chủ đề trùng chỉ là gợi ý rà soát.'
              : tab === 'repeated'
                ? 'Trùng chính xác sau khi chuẩn hóa khoảng trắng và chữ hoa/thường. Kiểm tra ý định tìm kiếm trước khi gộp trang.'
                : 'Chỉ đọc XML cùng giao thức, tên miền và cổng. Không tự mở các liên kết trong tệp người dùng tải lên.'}
        </div>
        {visible.length ? (
          <div className="horizontal">
            {tab === 'pages' ? (
              <PageTable rows={visible} view={view} />
            ) : tab === 'topics' ? (
              <table>
                <thead>
                  <tr>
                    <th>Từ khóa</th>
                    <th>Trang HTML</th>
                    <th>URL GSC</th>
                    <th>Trang có nhiều nhấp nhất</th>
                    <th>Nhận định</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((g) => (
                    <tr key={g.term}>
                      <td>
                        <button className="sa-url" onClick={() => setSelected({ topic: g })}>
                          {g.term}
                        </button>
                      </td>
                      <td>{g.html.length}</td>
                      <td>{g.owners.length || '—'}</td>
                      <td>{g.best ? path(g.best.url) : '—'}</td>
                      <td>
                        <button className="sa-more" onClick={() => setSelected({ topic: g })}>
                          {g.assessment}
                          <ChevronRight size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : tab === 'maps' ? (
              <table>
                <thead>
                  <tr>
                    <th>Tệp</th>
                    <th>Loại / kết quả</th>
                    <th>Số mục</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((g, i) => (
                    <tr key={i}>
                      <td>{g.url}</td>
                      <td>{g.error || (g.kind === 'index' ? 'Sitemap index' : 'URL set')}</td>
                      <td>{g.count ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Trường</th>
                    <th>Nội dung trùng</th>
                    <th>URL</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((g) => (
                    <tr key={g.text + g.label}>
                      <td>{g.label}</td>
                      <td>
                        <button className="sa-url" onClick={() => setSelected({ group: g })}>
                          {g.text}
                        </button>
                      </td>
                      <td>{g.members.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="empty">Chưa có kết quả phù hợp.</div>
        )}
        <footer className="row spread sa-pages">
          <span>
            {filtered.length ? offset + 1 : 0}–{offset + visible.length} / {format(filtered.length)} mục
          </span>
          <div className="row">
            <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>
              Trước
            </button>
            <span>
              {Math.min(page + 1, total)} / {total}
            </span>
            <button className="btn" disabled={page >= total - 1} onClick={() => setPage(page + 1)}>
              Sau
            </button>
          </div>
        </footer>
      </section>
      {!data.search && (
        <p className="sa-tip">
          Đã ghép số liệu theo URL: {joined}/{rows.length}.{' '}
          <button className="text-btn" onClick={goPerformance}>
            Nhập Query × Page trong Hiệu suất <ArrowRight size={14} />
          </button>
        </p>
      )}
      {selected && (
        <Dialog
          key={selected.row?.url || 'group'}
          title={selected.row ? 'Chi tiết URL' : selected.topic?.term || 'Trang có nội dung trùng'}
          close={() => setSelected(null)}
        >
          {selected.row ? (
            <RowDetail row={selected.row} rows={rows} view={view} />
          ) : selected.topic ? (
            <TopicDetail topic={selected.topic} rows={rows} view={view} />
          ) : (
            <div className="prose">
              <b>{selected.group.text}</b>
              {selected.group.members.map((i) => (
                <button key={i} className="sa-url" onClick={() => view(rows[i])}>
                  {rows[i].url}
                </button>
              ))}
            </div>
          )}
        </Dialog>
      )}
    </>
  )
}

export function SiteAudit({ visible, gsc, goPerformance }) {
  const [url, setUrl] = useState('')
  const [inspect, setInspect] = useState(false)
  const [limit, setLimit] = useState(500)
  const [mode, setMode] = useState(location.protocol === 'file:' ? 'file' : 'web')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [runId, setRunId] = useState(0)
  const controller = useRef(null)
  const files = useRef(null)
  const [pasted, setPasted] = useState('')
  useEffect(() => () => controller.current?.abort(), [])
  function clear() {
    setData(null)
    setError('')
    setRunId((id) => id + 1)
  }
  async function run(e) {
    e.preventDefault()
    if (controller.current) return
    const task = new AbortController()
    controller.current = task
    const state = {
      ...defaultData(),
      source: mode === 'web' ? 'Quét web' : 'Nhập cục bộ',
      target: url.trim(),
    }
    clear()
    setBusy(true)
    setData({ ...state })
    const emit = (event) => {
      if (task.signal.aborted) return
      if (event.type === 'map') state.maps.push(event)
      if (event.type === 'plan') {
        state.count = event.count
        state.summary = event.summary
      }
      if (event.type === 'page') state.pages.push(event.row)
      if (event.type === 'done') {
        state.finished = true
        state.limited = event.limited
        if (event.summary) state.summary = event.summary
      }
      if (event.type !== 'page' || state.pages.length % 10 === 0 || mode === 'web')
        setData({ ...state, maps: [...state.maps], pages: [...state.pages] })
    }
    try {
      if (mode === 'web') await remoteScan(url, limit, inspect, task.signal, emit)
      else {
        const selected = Array.from(files.current?.files || [])
        if (pasted.trim())
          selected.push(new File([pasted.trim()], 'sitemap.xml', { type: 'application/xml' }))
        await localScan(url, selected, limit, task.signal, emit)
      }
    } catch (err) {
      setError(task.signal.aborted ? 'Đã dừng. Chỉ hiển thị phần đã nhận.' : err.message)
    } finally {
      setData({ ...state })
      controller.current = null
      setBusy(false)
    }
  }
  if (!visible) return null
  const summary = data?.summary
  return (
    <div className="site-audit">
      <section className="panel sa-setup">
        <div className="sa-heading row spread">
          <div>
            <h1>Sitemap & chỉ mục</h1>
            <p>Đọc nhiều sitemap, kiểm tra từng URL và đối chiếu nội dung trong cùng website.</p>
          </div>
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              clear()
              setData(sampleScan())
            }}
          >
            <ChartColumn size={16} />
            Ví dụ 200 URL
          </button>
        </div>
        <form onSubmit={run}>
          <div className="row spread sa-options">
            <div className="row">
              <button
                type="button"
                aria-pressed={mode === 'web'}
                disabled={busy || location.protocol === 'file:'}
                onClick={() => setMode('web')}
              >
                <Globe2 size={16} />
                Quét web
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === 'file'}
                onClick={() => setMode('file')}
              >
                <FileUp size={16} />
                Nhập XML / HTML
              </button>
            </div>
            {mode === 'web' && (
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={inspect}
                  onChange={(e) => setInspect(e.target.checked)}
                />{' '}
                Xác minh Google index qua GSC
              </label>
            )}
          </div>
          <div className="row sa-start">
            <input
              aria-label="Website hoặc sitemap"
              disabled={busy}
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              spellCheck="false"
              autoComplete="off"
              required
              placeholder="https://example.com/sitemap.xml"
            />
            <select
              aria-label="Giới hạn URL"
              disabled={busy}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
            >
              {[50, 200, 500, 1000].map((n) => (
                <option key={n} value={n}>
                  Tối đa {format(n)} URL
                </option>
              ))}
            </select>
            {busy ? (
              <button key="stop" type="button" className="btn" onClick={() => controller.current?.abort()}>
                Dừng quét
              </button>
            ) : (
              <button key="go" className="btn primary">
                <ScanLine size={18} />
                {mode === 'web' ? 'Quét sitemap' : 'Phân tích tệp'}
              </button>
            )}
          </div>
          {mode === 'file' && (
            <div className="file-field">
              <label>
                Chọn cùng lúc các tệp .xml và .html của website trên
                <input type="file" ref={files} multiple disabled={busy} accept=".xml,.html,.htm" />
              </label>
              <label>
                Hoặc dán XML của sitemap
                <textarea
                  rows={3}
                  disabled={busy}
                  spellCheck={false}
                  value={pasted}
                  onChange={(e) => setPasted(e.target.value)}
                  placeholder="<urlset><url><loc>https://example.com/</loc></url></urlset>"
                />
              </label>
            </div>
          )}
          <p className="sa-tip">
            <CircleHelp size={15} />
            {mode === 'file'
              ? 'Chỉ xử lý trong trình duyệt. Ghép HTML bằng canonical cùng nguồn, nếu không có dùng tên tệp. XML riêng không có điểm HTML.'
              : inspect
                ? 'Cần quyền sở hữu GSC. Gửi URL tới Google URL Inspection, mỗi trang dùng một lượt hạn mức.'
                : 'Nhập URL chuẩn, đúng www và HTTPS. Chỉ quét HTML công khai cùng nguồn, không chạy JavaScript và không gửi nội dung cho AI.'}
          </p>
        </form>
      </section>
      {error && (
        <div className="gate-note" role="alert">
          {error}
        </div>
      )}
      {data && (
        <>
          <div className="sa-progress row spread">
            <div>
              <h2 className="row">
                {busy && <LoaderCircle size={18} className="spin" />}
                {data.source} · {data.target || '200 trang giả lập, không phải dữ liệu Google'}
              </h2>
              <p role="status">
                {data.maps.length} tệp đã xét · {data.pages.length}/{data.count || '—'} URL đã xử lý{' '}
                {busy ? '· Đang quét' : data.finished ? '· Kết thúc lượt quét' : ''}
              </p>
            </div>
            {!busy && (
              <button
                className="btn"
                onClick={() => {
                  clear()
                  setUrl('')
                  setPasted('')
                  if (files.current) files.current.value = ''
                }}
              >
                <Trash2 size={15} />
                Xóa
              </button>
            )}
          </div>
          {busy && <progress max={data.count || 1} value={data.count ? data.pages.length : undefined} />}
          {!!(
            summary.limited ||
            summary.failures ||
            summary.duplicates ||
            summary.ignored ||
            summary.omitted ||
            data.limited
          ) && (
            <p className="sa-warning">
              {summary.total ?? 0} URL phát hiện · {summary.failures || 0} XML lỗi / thiếu ·{' '}
              {summary.duplicates || 0} trùng · {summary.ignored || 0} mục không phù hợp ·{' '}
              {summary.omitted || 0} URL vượt giới hạn.{' '}
              {summary.limited || data.limited ? 'Chưa đọc hết do giới hạn tài nguyên.' : ''}
            </p>
          )}
          {!!(data.maps.length || data.pages.length) && (
            <Results key={runId} data={data} gsc={gsc} goPerformance={goPerformance} />
          )}
        </>
      )}
      {!data && (
        <section className="panel sa-start-help">
          <ListFilter size={20} />
          <div>
            <h3>Phân biệt ba trạng thái</h3>
            <p>
              Có trong sitemap là được khai báo. Không bị chặn chỉ cho biết khả năng thu thập. Chỉ URL
              Inspection mới xác nhận trạng thái Google đã ghi nhận.
            </p>
            <p>
              Để so lượt nhấp và truy vấn giữa các URL, nhập dữ liệu US trong{' '}
              <button className="text-btn" onClick={goPerformance}>
                Hiệu suất Google <ArrowRight size={15} />
              </button>
            </p>
          </div>
        </section>
      )}
    </div>
  )
}
