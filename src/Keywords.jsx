import { useState } from 'react'
import {
  Search,
  ChevronRight,
  Copy,
  Check,
  Upload,
  Trash2,
  ArrowUpRight,
  FileSpreadsheet,
} from 'lucide-react'
import { format } from './report'
import { parseQueries } from '../shared/queries.js'

function stats(row) {
  return [
    format(row?.volume),
    format(row?.clicks),
    format(row?.impressions),
    row?.ctr == null ? '—' : format(row.ctr * 100, 2) + '%',
    format(row?.position),
  ]
}

export function Keywords({ report, open, pickKeyword, clearImport }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [limit, setLimit] = useState(25)
  const match = (phrase) => phrase.toLowerCase().includes(search.trim().toLowerCase())
  const groups = report.groups
    .map((group, index) => ({ ...group, index }))
    .filter(
      (g) =>
        (filter === 'all' || g.priority === filter) &&
        [g.primary, g.topic, ...g.secondary, ...g.questions].some(match),
    )
  const queries = report.queries
    .filter((row) => match(row.query))
    .sort(
      (a, b) =>
        (b.clicks ?? -1) - (a.clicks ?? -1) ||
        (b.impressions ?? -1) - (a.impressions ?? -1) ||
        (b.volume ?? -1) - (a.volume ?? -1),
    )
  return (
    <div className="stack">
      <section className="panel kw-panel">
        <div className="kw-tools row spread">
          <div className="row">
            <label className="search-box row">
              <Search size={17} />
              <input
                aria-label="Tìm từ khóa"
                placeholder="Tìm từ khóa…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              className="btn"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Lọc ưu tiên"
            >
              <option value="all">Mọi ưu tiên</option>
              <option value="P0">Cao · P0</option>
              <option value="P1">Vừa · P1</option>
              <option value="P2">Thấp · P2</option>
            </select>
          </div>
          <button className="btn" onClick={() => open('import')}>
            <Upload size={15} />
            Nhập CSV từ khóa
          </button>
        </div>
        <p className="kw-description">
          Các nhóm dưới đây là gợi ý biên tập cho cùng một URL, không phải thứ hạng tại Mỹ. Mở từng nhóm để
          xem vị trí chèn, câu hỏi và cách triển khai.
        </p>
        <div className="kw-table-head kw-grid">
          <span>Nhóm từ khóa ({groups.length})</span>
          <span>Vị trí đề xuất</span>
          <span>Ưu tiên</span>
          <span>Lượt tìm / tháng</span>
          <span />
        </div>
        {groups.map((g) => (
          <button key={g.primary} className="kw-grid kw-row" onClick={() => pickKeyword(g.index)}>
            <span>
              <b>{g.primary}</b>
              <small>{g.intent}</small>
            </span>
            <span>{g.placement}</span>
            <span className={'priority ' + g.priority}>
              {g.priority === 'P0' ? 'Cao' : g.priority === 'P1' ? 'Vừa' : 'Thấp'} · {g.priority}
            </span>
            <span>{format(g.volumeUS ?? (g.stats?.query === g.primary ? g.stats?.volume : null))}</span>
            <ChevronRight size={17} />
          </button>
        ))}
        {!groups.length && (
          <div className="empty">
            {report.groups.length
              ? 'Không tìm thấy từ khóa phù hợp với bộ lọc.'
              : 'Chưa đủ thông tin để xác định chủ đề. Hãy bổ sung truy vấn thực tế bên dưới.'}
          </div>
        )}
        <p className="kw-description">
          {report.states.volume === 'ok'
            ? 'Nguồn: Google Ads US qua DataForSEO. '
            : 'Lượng tìm kiếm cần có số liệu Google Ads US hoặc cột Volume trong CSV. '}
          Dấu “—” nghĩa là chưa có dữ liệu, không phải 0.
        </p>
      </section>
      <section className="panel queries">
        <div className="panel-top row spread">
          <div className="row heading-group">
            <FileSpreadsheet size={20} />
            <h3>Truy vấn thực tế tại Mỹ</h3>
          </div>
          {report.imported && (
            <button className="icon-btn" title="Bỏ dữ liệu CSV" onClick={clearImport}>
              <Trash2 size={17} />
            </button>
          )}
        </div>
        {report.queries.length ? (
          <>
            <p className="kw-description">
              {report.imported ? `CSV · ${report.imported}` : 'Google Search Console · 90 ngày · Hoa Kỳ'} ·{' '}
              {queries.length} truy vấn. Ưu tiên xem những từ có nhiều lượt hiển thị ở vị trí 5–20.
            </p>
            <div className="horizontal">
              <table>
                <thead>
                  <tr>
                    {['Truy vấn', 'Tìm/tháng', 'Nhấp', 'Hiển thị', 'CTR', 'Vị trí TB'].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {queries.slice(0, limit).map((row) => (
                    <tr key={row.query}>
                      <td>
                        {row.query} {row.cannibalization && <span className="tag warn">Nhiều URL</span>}
                      </td>
                      {stats(row).map((v, i) => (
                        <td key={i}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {queries.length > limit && (
              <div className="panel-bottom">
                <button className="text-btn" onClick={() => setLimit(limit + 50)}>
                  Xem thêm
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="empty">
            <p>
              Nhập CSV đã lọc theo quốc gia và URL từ Search Console hoặc Bing để xem truy vấn có dữ liệu
              thực.
            </p>
            <button className="text-btn" onClick={() => open('import')}>
              Chọn tệp CSV <ArrowUpRight size={15} />
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

export function KeywordDetail({ group }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  const words = [group.primary, ...group.secondary].join('\n')
  async function copy() {
    try {
      await navigator.clipboard.writeText(words)
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    } catch {
      setManual(true)
    }
  }
  return (
    <div className="prose detail-kw">
      <div className="row spread">
        <span className="muted">{group.intent}</span>
        <button onClick={copy} className="text-btn">
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Đã sao chép' : 'Sao chép nhóm'}
        </button>
      </div>
      {manual && <textarea readOnly onFocus={(e) => e.target.select()} value={words} />}
      <div className="chips">
        {group.secondary.map((word) => (
          <span key={word}>{word}</span>
        ))}
      </div>
      {group.stats && (
        <div className="note">
          <b>Truy vấn khớp: {group.stats.query}</b>
          <p>
            {['Lượt tìm/tháng', 'Nhấp', 'Hiển thị', 'CTR', 'Vị trí TB']
              .map((name, i) => `${name}: ${stats(group.stats)[i]}`)
              .join(' · ')}
          </p>
          {group.stats.cannibalization && (
            <p>Truy vấn này có nhiều URL cùng miền. Kiểm tra khả năng cạnh tranh nội bộ.</p>
          )}
        </div>
      )}
      {group.months?.length > 0 && (
        <details>
          <summary>Lượng tìm kiếm theo tháng (Mỹ)</summary>
          <dl className="rows">
            {group.months.map((row) => (
              <div key={row.month}>
                <dt>{row.month}</dt>
                <dd>{format(row.volume)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      <h4>{group.placement}</h4>
      <p>{group.action}</p>
      <h4>Câu hỏi nên trả lời</h4>
      <ul>
        {group.questions.map((q) => (
          <li key={q}>{q}</li>
        ))}
      </ul>
      <h4>Giá trị mới cho người đọc</h4>
      <p>{group.angle}</p>
      <h4>Kênh phân phối và câu hỏi theo dõi AI</h4>
      <p>{group.channels}</p>
    </div>
  )
}

export function ImportCSV({ report, onImport, comparison = false }) {
  const [error, setError] = useState('')
  const [pasted, setPasted] = useState('')
  const [scope, setScope] = useState('page')
  async function read(file) {
    if (!file) return
    try {
      if (file.size > 3 * 1024 * 1024) throw new Error('Hãy chọn CSV nhỏ hơn 3 MiB.')
      const rows = parseQueries(await file.text(), report.url, scope)
      onImport(rows, file.name || 'Bảng đã dán', scope)
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <div className="prose">
      <p>
        Xuất CSV từ Google Search Console, Bing Webmaster Tools hoặc công cụ từ khóa. Chọn{' '}
        <b>United States</b> và đúng URL trước khi xuất nếu tệp không có cột Country hoặc Page.
      </p>
      <div className="note">{report.url}</div>
      {comparison && (
        <label>
          Phạm vi bảng truy vấn{' '}
          <select className="btn" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="page">URL đã nhập</option>
            <option value="domain">Toàn hostname</option>
          </select>
          <p className="small">
            Dùng cùng kỳ báo cáo cho các bên. Chỉ gộp các dòng không trùng dữ liệu; chọn toàn hostname nếu cần
            tính cả các trang con.
          </p>
        </label>
      )}
      <p>
        Cần một cột <b>Top queries</b>, <b>Grounding queries</b> hoặc <b>Keyword</b>. Các cột tùy chọn:
        Clicks, Impressions, CTR, Position, Volume, Country và Page.
      </p>
      <label className="file-field">
        CSV UTF-8 · tối đa 3 MiB
        <input type="file" accept=".csv,.tsv,text/csv" onChange={(e) => read(e.target.files[0])} />
      </label>
      <label>
        Hoặc dán bảng CSV / TSV có dòng tiêu đề
        <textarea
          rows={4}
          placeholder="Query,Clicks,Impressions,CTR,Position,Country"
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
        />
      </label>
      <button className="btn primary" disabled={!pasted.trim()} onClick={() => read(new Blob([pasted]))}>
        Nhập bảng đã dán
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="small">
        Tệp được xử lý ngay trong trình duyệt. Số liệu mới chỉ được ghép với truy vấn khớp, không ảnh hưởng
        đến điểm SEO.
      </p>
    </div>
  )
}
