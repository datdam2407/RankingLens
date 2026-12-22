import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Globe2,
  LoaderCircle,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react'
import { Dialog } from './Details'
import { download } from './report'
import { queryKey } from '../shared/queries.js'
import {
  exampleSource,
  expandKeywords,
  isQuestion,
  localSource,
  mergeResearch,
  parseResearch,
  publicKeywords,
  reportKeywords,
  researchCsv,
  searchIntent,
  splitKeywords,
  tools,
} from '../shared/research.js'
import './Research.css'

const directory = [
  [
    'planner',
    'https://business.google.com/en-all/ad-tools/keyword-planner/',
    'Lượt tìm và giá thầu quảng cáo. Cạnh tranh quảng cáo không phải KD SEO.',
  ],
  [
    'trends',
    'https://trends.google.com.vn/trends/',
    'Mức quan tâm tương đối 0–100 và truy vấn liên quan, không phải lượt tìm.',
  ],
  [
    'gsc',
    'https://search.google.com/search-console/about',
    'Truy vấn, lượt nhấp, hiển thị, CTR và vị trí trên trang bạn có quyền xem.',
  ],
  [
    'vn',
    'https://keywordplanner.vn/',
    'Khám phá ý tưởng từ khóa. Kiểm tra thị trường và tiền tệ trước khi nhập.',
  ],
  [
    'semrush',
    'https://vi.semrush.com/analytics/keywordmagic/',
    'Keyword Magic Tool · Nhóm từ, ý định, lượt tìm, CPC và KD.',
  ],
  [
    'ahrefs',
    'https://ahrefs.com/keywords-explorer',
    'Keywords Explorer · Độ khó SEO, lượt tìm và chủ đề liên quan.',
  ],
  ['moz', 'https://moz.com/explorer', 'Keyword Explorer · Ý tưởng, độ khó và ước tính nhu cầu tìm kiếm.'],
  ['kwfinder', 'https://mangools.com/kwfinder', 'Từ khóa dài, lượt tìm theo địa điểm và độ khó SEO.'],
  ['keywordtool', 'https://keywordtool.io/', 'Gợi ý tự động và câu hỏi. Các chỉ số chi tiết tùy gói.'],
]
const filtersOff = { query: '', type: '', intent: '', source: '', volume: '', kd: '', cpc: '' }
const pageSize = 25
const count = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 })
const metrics = {
  volume: 'Lượt tìm/tháng',
  kd: 'KD SEO',
  cpc: 'CPC (USD)',
  clicks: 'Lượt nhấp',
  impressions: 'Hiển thị',
  ctr: 'CTR',
  position: 'Vị trí TB',
}
function metric(key, value) {
  if (value == null) return '—'
  if (key === 'cpc') return usd.format(value)
  if (key === 'ctr') return count.format(value * 100) + '%'
  return count.format(value)
}
function examples() {
  return mergeResearch(
    [
      ['cold brew coffee', 'i', 33100, 68, 1.43, [22, 25, 32, 46, 64, 77, 84, 80, 61, 43, 34, 30]],
      ['how to make cold brew coffee', 'i', 14800, 43, 0.81, [15, 23, 27, 23, 43, 48, 60, 53, 38, 37, 28, 40]],
      ['cold brew coffee maker', 'c', 9900, 36, 1.17, [38, 32, 35, 43, 40, 53, 66, 37, 40, 51, 64, 69]],
      ['cold brew coffee near me', 't', 5400, 27, 1.94, [20, 16, 33, 27, 37, 38, 55, 42, 40, 35, 42, 49]],
      ['best coffee for cold brew', 'c', 3600, 31, 1.09, [42, 39, 38, 40, 54, 47, 52, 60, 53, 67, 62, 65]],
      ['cold brew vs iced coffee', 'i', 2900, 24, 0.62, [23, 19, 16, 19, 32, 39, 37, 42, 33, 25, 20, 27]],
      ['where to buy cold brew coffee', 't', 720, 17, 1.82, [19, 24, 24, 22, 29, 37, 35, 39, 29, 24, 28, 34]],
      ['how long does cold brew last', 'i', 390, 12, 0.47, [15, 13, 18, 13, 22, 20, 21, 34, 28, 31, 38, 44]],
    ].map(([keyword, intent, volume, kd, cpc, values]) => ({
      keyword,
      intent: searchIntent(intent),
      volume,
      kd,
      cpc,
      source: exampleSource,
      trend: { values, unit: 'Chỉ số giả lập' },
    })),
  )
}

function ResourceLinks() {
  return (
    <div className="rs-directory">
      <p>
        Liên kết mở trang chính thức, không đính kèm từ khóa. Một số công cụ cần đăng nhập hoặc trả phí. Tải
        CSV/TSV tại nguồn rồi nhập vào RankLens.
      </p>
      {directory.map(([id, url, description]) => (
        <a key={id} href={url} rel="noreferrer noopener" target="_blank">
          <b>
            {tools[id]} <ArrowUpRight size={15} />
          </b>
          <span>{description}</span>
        </a>
      ))}
    </div>
  )
}

async function decodeFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const encoding =
    bytes[0] === 255 && bytes[1] === 254
      ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255
        ? 'utf-16be'
        : 'utf-8'
  return new TextDecoder(encoding, { fatal: true }).decode(bytes)
}

function ImportForm({ add }) {
  const [source, setSource] = useState('')
  const [text, setText] = useState('')
  const [files, setFiles] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const size = files.reduce((sum, file) => sum + file.size, new Blob([text]).size)
      if (size > 5 * 1024 * 1024 || files.length > 10)
        throw new Error('Chọn tối đa 10 tệp, tổng dữ liệu tối đa 5 MB.')
      const tables = await Promise.all(files.map(decodeFile))
      if (!active.current) return
      if (text.trim()) tables.push(text)
      const read = tables.map((table) => parseResearch(table, source))
      const rows = mergeResearch(...read.map((batch) => batch.rows))
      const skipped = read.reduce((n, batch) => n + batch.skipped, 0)
      add(
        rows,
        `Đã nhập ${count.format(rows.length)} từ khóa.` +
          (skipped ? ` Bỏ qua ${skipped} dòng sai định dạng hoặc ngoài Mỹ.` : ''),
      )
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'Không đọc được tệp. Hãy lưu lại dưới dạng CSV UTF-8 hoặc TSV.'
          : err.message,
      )
      setBusy(false)
    }
  }
  return (
    <form className="rs-form" onSubmit={submit}>
      <p>
        Dữ liệu chỉ được đọc trong trình duyệt. Dùng bảng thị trường Mỹ với CPC bằng USD. Nếu không có cột quốc
        gia hoặc tiền tệ, hệ thống sẽ giả định US/USD.
      </p>
      <label>
        Nguồn dữ liệu
        <select className="btn" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Tự nhận diện theo tiêu đề</option>
          {Object.entries(tools).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Chọn tệp CSV/TSV (tối đa 5 MB)
        <input type="file" multiple accept=".csv,.tsv,.txt" onChange={(e) => setFiles([...e.target.files])} />
      </label>
      <label>
        Dán dữ liệu
        <textarea
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          placeholder={'Keyword,Volume,KD,CPC (USD),Intent\nhoặc dán bảng có tiêu đề từ trang tính'}
        />
      </label>
      <small>
        Hỗ trợ Keyword, Query, Từ khóa, chuỗi thời gian và truy vấn liên quan Google Trends. Khi trùng từ khóa,
        mỗi chỉ số mới có giá trị sẽ thay chỉ số cũ. Giới hạn 20.000 từ khóa.
      </small>
      {error && <p role="alert">{error}</p>}
      <button className="btn primary" disabled={busy || (!text.trim() && !files.length)}>
        <Upload size={16} /> {busy ? 'Đang đọc…' : 'Nhập vào bảng'}
      </button>
    </form>
  )
}

// Keep paid input isolated. No path from imports, reports, examples or local seeds
// to the network. Closing the dialog also discards the draft and confirmation.
function PaidForm({ add }) {
  const [draft, setDraft] = useState('')
  const [keywords, setKeywords] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])
  function preview() {
    try {
      setError('')
      const lines = draft
        .split(/[,;\r\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      setKeywords(publicKeywords(lines))
    } catch (err) {
      setError(err.message)
    }
  }
  async function send() {
    if (!keywords || pending.current) return
    setBusy(true)
    setError('')
    const controller = new AbortController()
    pending.current = controller
    try {
      const response = await fetch('/api/keyword-research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords, confirm: true }),
        signal: controller.signal,
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      })
      const result = await response.json()
      if (!response.ok || result.error || !Array.isArray(result.rows)) {
        setError(result.error || 'Không thể tra cứu. Kiểm tra cấu hình máy chủ.')
      } else if (!result.rows.length) {
        setError('DataForSEO không có dữ liệu cho các từ đã nhập. Lần tra cứu này có thể vẫn bị tính phí.')
      } else if (!controller.signal.aborted) {
        add(result.rows, `DataForSEO Labs trả về ${result.rows.length}/${keywords.length} từ khóa.`)
      }
    } catch {
      setError('Không nhận được kết quả. Kiểm tra máy chủ và chi phí trước khi thử lại.')
    } finally {
      pending.current = null
      setBusy(false)
      setKeywords(null)
    }
  }
  return (
    <div className="rs-form">
      <p>
        DataForSEO Labs · Google Mỹ, tiếng Anh. Máy chủ cần bật dịch vụ và cấu hình tài khoản. Mỗi lần gửi có
        thể phát sinh phí theo tài khoản, kể cả khi đóng cửa sổ trong lúc tra cứu.
      </p>
      {!keywords ? (
        <>
          <label>
            Từ khóa công khai (tối đa 100)
            <textarea
              rows={6}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mỗi từ khóa một dòng hoặc cách nhau bằng dấu phẩy"
            />
          </label>
          <small>
            Không nhập thông tin khách hàng, URL, tên miền hoặc dữ liệu riêng. Không tự gửi từ khóa trong bảng,
            tệp hay báo cáo.
          </small>
          {error && <p role="alert">{error}</p>}
          <button className="btn primary" disabled={!draft.trim()} onClick={preview}>
            Kiểm tra trước khi gửi <ChevronRight size={16} />
          </button>
        </>
      ) : (
        <>
          <b>Chỉ gửi {keywords.length} từ khóa sau đến DataForSEO:</b>
          <ul className="rs-preview">
            {keywords.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <div className="row spread">
            <button className="btn" disabled={busy} onClick={() => setKeywords(null)}>
              Chỉnh sửa
            </button>
            <button className="btn primary" disabled={busy} onClick={send}>
              {busy ? (
                <>
                  <LoaderCircle className="spin" size={16} /> Đang tra cứu…
                </>
              ) : (
                'Xác nhận gửi và trả phí'
              )}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function Trend({ trend, related }) {
  if (!trend) return related || '—'
  const values = trend.values
  const points = values.filter((v) => v != null)
  const low = Math.min(...points)
  const range = Math.max(...points) - low
  const path = values
    .map((v, i) => {
      if (v == null) return ''
      const x = (i / (values.length - 1)) * 78 + 1
      const y = range ? 22 - ((v - low) / range) * 18 : 13
      return `${values[i - 1] == null ? 'M' : 'L'}${x} ${y}`
    })
    .join(' ')
  const label = [trend.unit, trend.period, values.map((v) => v ?? '—').join(' · ')].filter(Boolean).join(': ')
  return (
    <svg className="rs-chart" viewBox="0 0 80 26" role="img" aria-label={label}>
      <title>{label}</title>
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

function TermDetails({ row }) {
  const labels = { ...metrics, intent: 'Ý định', related: 'Truy vấn liên quan' }
  return (
    <div className="rs-form">
      <p>Nguồn: {row.sources.join(' · ')}</p>
      <dl className="rs-breakdown">
        {Object.entries(labels).map(([key, title]) => (
          <div key={key}>
            <dt>{title}</dt>
            <dd>
              {metrics[key] ? metric(key, row[key]) : row[key] || '—'}
              {row.by[key] && <small>{row.by[key]}</small>}
            </dd>
          </div>
        ))}
      </dl>
      {row.trend && (
        <div className="rs-series">
          <b>{row.trend.unit}</b> · {row.by.trend} {row.trend.period}
          <Trend trend={row.trend} />
          <small>{row.trend.values.map((v) => v ?? '—').join(' · ')}</small>
        </div>
      )}
      <small>
        Không cộng các ước tính từ nhiều công cụ. KD SEO cùng thang 0–100 nhưng mỗi nguồn có phương pháp riêng.
        Ý định từ gợi ý cục bộ chỉ là suy đoán.
      </small>
    </div>
  )
}

function findRows(rows, filters, sort) {
  const { query, type, intent, source, volume, kd, cpc } = filters
  const search = queryKey(query)
  const { column, direction } = sort
  return rows
    .filter(
      (r) =>
        r.keyword.includes(search) &&
        (!type || (type === 'question' ? isQuestion(r.keyword) : r.keyword.split(' ').length >= 4)) &&
        (!intent || r.intent?.includes(intent)) &&
        (!source || r.sources.includes(source)) &&
        (volume === '' || (r.volume != null && r.volume >= +volume)) &&
        (kd === '' || (r.kd != null && r.kd <= +kd)) &&
        (cpc === '' || (r.cpc != null && r.cpc <= +cpc)),
    )
    .sort((a, b) => {
      const x = a[column],
        y = b[column]
      if (x == null || y == null) return Number(x == null) - Number(y == null)
      return direction * (typeof x === 'string' ? x.localeCompare(y, 'vi') : x - y)
    })
}

const initialSort = { column: 'volume', direction: -1 }
const titles = {
  links: 'Nguồn tra cứu',
  import: 'Nhập CSV/TSV',
  paid: 'Tra cứu trả phí',
  clear: 'Xóa bảng từ khóa?',
}
export function Research({ visible, report }) {
  const [rows, setRows] = useState(examples)
  const [seeds, setSeeds] = useState('')
  const [modal, setModal] = useState(null)
  const [message, setMessage] = useState('')
  const [filters, setFilters] = useState(filtersOff)
  const [expanded, setExpanded] = useState(false)
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState(initialSort)
  const matches = useMemo(() => findRows(rows, filters, sort), [rows, filters, sort])
  const sources = useMemo(() => [...new Set(rows.flatMap((r) => r.sources))], [rows])
  const columns = useMemo(
    () =>
      Object.entries(metrics).filter(
        ([key]) => ['volume', 'kd', 'cpc'].includes(key) || rows.some((r) => r[key] != null),
      ),
    [rows],
  )
  if (!visible) return null
  const demo = sources.includes(exampleSource)
  const filtered = Object.values(filters).some(Boolean)
  const pages = Math.ceil(matches.length / pageSize)
  const first = page * pageSize
  function filter(patch) {
    setFilters({ ...filters, ...patch })
    setPage(0)
  }
  function replace(next, notice) {
    setRows(next)
    setMessage(notice)
    filter(filtersOff)
    setSort(initialSort)
    setModal(null)
  }
  function add(incoming, notice) {
    replace(mergeResearch(demo ? [] : rows, incoming), notice)
  }
  function generate(fromReport) {
    try {
      const terms = splitKeywords(seeds)
      if (fromReport && (!report || report.source === 'example' || report.demo)) {
        setMessage(
          'Cần phân tích một URL hoặc tệp HTML trước khi lấy từ khóa. Báo cáo mẫu không được nhập vào bảng.',
        )
        return
      }
      const incoming = fromReport ? reportKeywords(report, terms) : expandKeywords(terms)
      if (!incoming.length) {
        setMessage('Không có từ phù hợp trong báo cáo. Xóa từ khóa gốc để lấy tất cả cụm từ của báo cáo.')
        return
      }
      add(
        incoming,
        fromReport
          ? `Đã lấy ${incoming.length} từ khóa từ báo cáo.`
          : `Đã tạo ${incoming.length} từ khóa. Ý định là gợi ý, không phải số liệu đo lường.`,
      )
    } catch (err) {
      setMessage(err.message)
    }
  }
  function heading(column, title) {
    const active = sort.column === column
    const Icon = !active ? ArrowUpDown : sort.direction === 1 ? ArrowUp : ArrowDown
    return (
      <th
        scope="col"
        key={column}
        aria-sort={!active ? 'none' : sort.direction === 1 ? 'ascending' : 'descending'}
      >
        <button
          onClick={() => {
            const ascending = column === 'keyword' || column === 'intent'
            setSort({ column, direction: active ? -sort.direction : ascending ? 1 : -1 })
            setPage(0)
          }}
        >
          {title} <Icon size={13} />
        </button>
      </th>
    )
  }
  return (
    <div className="research-page">
      <section className="rs-hero">
        <div className="row spread">
          <div>
            <h1>Tra cứu từ khóa</h1>
            <p>Khám phá cụm từ dài và câu hỏi · Google Mỹ · Tiếng Anh</p>
          </div>
          <button className="btn" onClick={() => setModal('links')}>
            <BookOpen size={16} /> Nguồn tra cứu
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            generate(false)
          }}
          className="rs-seed"
        >
          <label>
            <Search size={20} />
            <input
              aria-label="Từ khóa gốc"
              value={seeds}
              onChange={(e) => setSeeds(e.target.value)}
              maxLength={2100}
              placeholder="Nhập từ khóa tiếng Anh, cách nhau bằng dấu phẩy…"
              autoComplete="off"
              type="search"
              spellCheck={false}
            />
          </label>
          <button className="btn">Tạo gợi ý</button>
        </form>
        <div className="row spread rs-actions">
          <small>Gợi ý xử lý tại chỗ · Không gửi dữ liệu đến AI</small>
          <div className="row">
            <button
              onClick={() => generate(true)}
              title="Lấy các từ phù hợp với từ khóa gốc hoặc để trống để lấy tất cả"
            >
              <FileText size={16} /> Từ báo cáo
            </button>
            <button onClick={() => setModal('import')}>
              <Upload size={16} /> Nhập CSV/TSV
            </button>
            {location.protocol !== 'file:' && (
              <button onClick={() => setModal('paid')}>
                <Globe2 size={16} /> Tra cứu trả phí
              </button>
            )}
          </div>
        </div>
      </section>
      {message && (
        <p className="rs-message" role="status">
          {message}
        </p>
      )}
      <section className="panel rs-table">
        <div className="row spread rs-title">
          <div className="row">
            <h2>
              Danh sách từ khóa <span>({count.format(rows.length)})</span>
            </h2>
            {demo && <span className="rs-demo">Dữ liệu giả lập</span>}
          </div>
          <div className="row">
            {!rows.length && (
              <button className="text-btn" onClick={() => replace(examples(), '')}>
                Xem ví dụ
              </button>
            )}
            <button
              className="btn"
              disabled={!matches.length}
              onClick={() =>
                download(researchCsv(matches), demo ? 'ranklens-demo.csv' : 'ranklens-keywords-us.csv')
              }
            >
              <Download size={15} /> Xuất CSV
            </button>
            <button
              className="icon-btn"
              aria-label="Xóa bảng"
              title="Xóa bảng"
              disabled={!rows.length}
              onClick={() => setModal('clear')}
            >
              <Trash2 size={17} />
            </button>
          </div>
        </div>
        <div className="rs-tools">
          <label className="rs-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Tìm trong bảng…"
              aria-label="Tìm trong bảng"
              value={filters.query}
              onChange={(e) => filter({ query: e.target.value })}
            />
          </label>
          <select
            className="btn"
            aria-label="Dạng từ khóa"
            value={filters.type}
            onChange={(e) => filter({ type: e.target.value })}
          >
            <option value="">Mọi dạng</option>
            <option value="question">Câu hỏi</option>
            <option value="long">Cụm dài (≥ 4 từ)</option>
          </select>
          <select
            className="btn"
            aria-label="Ý định"
            value={filters.intent}
            onChange={(e) => filter({ intent: e.target.value })}
          >
            <option value="">Mọi ý định</option>
            {['i', 'c', 't', 'n'].map((code) => (
              <option key={code}>{searchIntent(code)}</option>
            ))}
          </select>
          <select
            className="btn"
            aria-label="Nguồn"
            value={filters.source}
            onChange={(e) => filter({ source: e.target.value })}
          >
            <option value="">Mọi nguồn</option>
            {sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button className="btn" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <SlidersHorizontal size={15} /> Lọc chỉ số
          </button>
          {filtered && (
            <button className="text-btn" onClick={() => filter(filtersOff)}>
              Xóa lọc
            </button>
          )}
        </div>
        {expanded && (
          <div className="rs-tools rs-limits">
            {[
              ['volume', 'Lượt tìm tối thiểu'],
              ['kd', 'KD tối đa'],
              ['cpc', 'CPC tối đa (USD)'],
            ].map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  min="0"
                  step={key === 'cpc' ? 'any' : 1}
                  max={key === 'kd' ? 100 : undefined}
                  placeholder="Không giới hạn"
                  value={filters[key]}
                  onChange={(e) => filter({ [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
        )}
        {!matches.length ? (
          <div className="rs-empty">
            {rows.length ? 'Không có từ khóa khớp với bộ lọc.' : 'Nhập từ khóa gốc hoặc CSV/TSV để bắt đầu.'}
          </div>
        ) : (
          <div className="horizontal" tabIndex={0} role="region" aria-label="Bảng chỉ số từ khóa">
            <table>
              <thead>
                <tr>
                  {heading('keyword', 'Từ khóa')}
                  {heading('intent', 'Ý định')}
                  {columns.map(([key, title]) => heading(key, title))}
                  <th scope="col">Xu hướng</th>
                  <th scope="col">Nguồn</th>
                </tr>
              </thead>
              <tbody>
                {matches.slice(first, first + pageSize).map((r) => (
                  <tr key={r.keyword}>
                    <td>
                      <button className="rs-term" onClick={() => setModal(r)}>
                        {r.keyword}
                      </button>
                    </td>
                    <td title={r.by.intent}>
                      {r.intent ? (
                        <span className="rs-intent">
                          {r.intent}
                          {r.by.intent === localSource ? ' *' : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    {columns.map(([key]) => (
                      <td key={key} title={r.by[key]}>
                        {key === 'kd' && r.kd != null && (
                          <span
                            className="rs-dot"
                            data-level={r.kd < 30 ? 'low' : r.kd < 60 ? 'medium' : 'high'}
                          />
                        )}
                        {metric(key, r[key])}
                      </td>
                    ))}
                    <td>
                      <Trend trend={r.trend} related={r.related} />
                    </td>
                    <td title={r.sources.join(' · ')}>
                      {r.sources[0]}
                      {r.sources.length > 1 && ` +${r.sources.length - 1}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="row spread rs-foot">
          <small>
            {matches.length
              ? `${count.format(first + 1)}–${count.format(Math.min(first + pageSize, matches.length))} / `
              : ''}
            {count.format(matches.length)} từ khóa
          </small>
          <div className="row">
            {pages > 1 && (
              <>
                <button
                  className="icon-btn"
                  disabled={!page}
                  aria-label="Trang trước"
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <small>
                  {page + 1} / {pages}
                </small>
                <button
                  className="icon-btn"
                  disabled={page + 1 >= pages}
                  aria-label="Trang sau"
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </>
            )}
          </div>
        </div>
      </section>
      <p className="rs-note">
        {demo ? 'Ví dụ được thay thế khi thêm dữ liệu của bạn. ' : ''}Chọn từ khóa để xem nguồn từng chỉ số. KD
        là độ khó SEO, không phải cạnh tranh quảng cáo. Dấu — là thiếu dữ liệu.
        {sources.includes(localSource) && ' * Ý định suy đoán cục bộ.'} Bảng chỉ lưu trong phiên này.
      </p>
      {modal && (
        <Dialog title={modal.keyword || titles[modal]} close={() => setModal(null)}>
          {modal === 'links' && <ResourceLinks />}
          {modal === 'import' && <ImportForm add={add} />}
          {modal === 'paid' && <PaidForm add={add} />}
          {modal.keyword && <TermDetails row={modal} />}
          {modal === 'clear' && (
            <div className="rs-form">
              <p>Tất cả từ khóa và số liệu trong bảng này sẽ bị xóa. Báo cáo SEO không bị ảnh hưởng.</p>
              <div className="row spread">
                <button className="btn" onClick={() => setModal(null)}>
                  Hủy
                </button>
                <button
                  className="btn primary"
                  onClick={() => {
                    setSeeds('')
                    replace([], '')
                  }}
                >
                  Xóa bảng
                </button>
              </div>
            </div>
          )}
        </Dialog>
      )}
    </div>
  )
}
