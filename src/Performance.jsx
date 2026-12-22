import { useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Download,
  FileUp,
  LoaderCircle,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  analyzePerformance,
  byteLimit,
  inRank,
  manualKeywords,
  parsePerformance,
  performanceCSV,
  readSerp,
  samplePerformance,
  serpMovements,
} from '../shared/performance.js'
import { queryKey } from '../shared/queries.js'
import { dateTime, download, format } from './report'
import './Performance.css'

const fields = [
  ['clicks', 'Lượt nhấp'],
  ['impressions', 'Lượt hiển thị'],
  ['ctr', 'CTR'],
  ['position', 'Vị trí TB'],
]
const offline = () => typeof location === 'undefined' || location.protocol === 'file:'
const display = (field, n) => (field === 'ctr' && n != null ? `${format(n * 100, 2)}%` : format(n, 2))
const day = () => new Date().toISOString().slice(0, 10)

async function request(endpoint, payload) {
  let data
  try {
    const response = await fetch(`/api/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...payload, confirm: true }),
      signal: AbortSignal.timeout(45000),
    })
    data = await response.json()
    if (!response.ok && !data?.error) throw new Error()
  } catch {
    throw new Error('Không nhận được phản hồi. Kiểm tra máy chủ riêng và hạn mức trước khi thử lại.')
  }
  if (data.error) throw new Error(data.error)
  return data
}

function FileButton({ children, accept, choose, disabled }) {
  const ref = useRef(null)
  return (
    <>
      <input
        hidden
        ref={ref}
        type="file"
        accept={accept}
        onChange={(e) => {
          if (e.target.files[0]) choose(e.target.files[0])
          e.target.value = ''
        }}
      />
      <button className="btn" disabled={disabled} onClick={() => ref.current.click()}>
        <FileUp size={15} />
        {children}
      </button>
    </>
  )
}

function Period({ title, value, change, busy }) {
  return (
    <div className="pf-period">
      <div className="row spread">
        <b>{title}</b>
        <FileButton accept=".csv,.tsv,.txt" disabled={busy} choose={change}>
          Chọn tệp
        </FileButton>
      </div>
      {typeof value === 'string' ? (
        <textarea
          rows="4"
          aria-label={title}
          placeholder={'Dán CSV hoặc TSV ở đây…\nQuery,Page,Clicks,Impressions,CTR,Position'}
          disabled={busy}
          value={value}
          spellCheck={false}
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <div className="row spread pf-file">
          <span>{value.name}</span>
          <button className="icon-btn" disabled={busy} aria-label="Bỏ tệp" onClick={() => change('')}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  )
}

async function localPeriod(input) {
  if (input.size > byteLimit) throw new Error('Tệp vượt quá 16 MB. Hãy xuất khoảng thời gian ngắn hơn.')
  return parsePerformance(typeof input === 'string' ? input : await input.text())
}

function ImportPeriods({ draft, setDraft, run, busy, apply }) {
  const [consent, setConsent] = useState(false)
  const submit = () =>
    run(async () => {
      const current = await localPeriod(draft.current)
      const previous = draft.previous ? await localPeriod(draft.previous) : null
      apply({ current, previous }, 'CSV / TSV')
    })
  return (
    <section className="panel pf-form">
      <h2>Nhập dữ liệu Search Console</h2>
      <p>
        Chọn hai kỳ dài bằng nhau trên cùng website, cùng bộ lọc Web · Hoa Kỳ. Nếu có cột Country, chỉ giữ
        dòng Mỹ.
      </p>
      <div className="pf-grid">
        <Period
          title="Kỳ này"
          value={draft.current}
          change={(current) => setDraft({ ...draft, current })}
          busy={busy}
        />
        <Period
          title="Kỳ trước · tùy chọn"
          value={draft.previous}
          change={(previous) => setDraft({ ...draft, previous })}
          busy={busy}
        />
      </div>
      <p>
        <b>Query × Page</b> cho biết URL nào đang cạnh tranh. Bảng chỉ có Top queries hoặc Top pages cũng
        dùng được, nhưng không thể ghép hai bảng này với nhau.
      </p>
      <div className="row spread pf-end">
        <small className="row">
          <ShieldCheck size={16} />
          Tệp chỉ xử lý trong bộ nhớ trình duyệt · UTF-8 · tối đa 16 MB và 50.000 dòng mỗi kỳ.
        </small>
        <button className="btn primary" disabled={busy || !draft.current} onClick={submit}>
          Phân tích <ArrowRight size={15} />
        </button>
      </div>
      {!offline() && (
        <details className="pf-connect">
          <summary>Đọc trực tiếp từ Google Search Console</summary>
          <p>
            Chỉ dùng trên máy chủ riêng đã bật báo cáo. Lấy Query × Page tại Mỹ trong 28 ngày kết thúc cách
            đây 3 ngày và 28 ngày liền trước (giờ Thái Bình Dương).
          </p>
          <label className="row">
            <input
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={(e) => setConsent(e.target.checked)}
            />
            Tôi có quyền đọc thuộc tính đã cấu hình. Chỉ gửi yêu cầu đến Google, không gửi bảng đã nhập.
          </label>
          <button
            className="btn"
            disabled={!consent || busy}
            onClick={() => {
              setConsent(false)
              run(async () => apply(await request('search-analytics', {}), 'Google Search Console'))
            }}
          >
            Tải hai kỳ từ Google
          </button>
        </details>
      )}
    </section>
  )
}

function Metric({ row, field, compared }) {
  const value = row.current?.[field],
    old = row.previous?.[field]
  const change = field === 'position' ? row.movement : field === 'clicks' ? row.clicksDelta : null
  const delta = change == null ? 0 : +change.toFixed(2)
  return (
    <>
      <span>{display(field, value)}</span>
      {compared && (
        <small>
          Trước: {display(field, old)}
          {!!delta && (
            <strong className={delta > 0 ? 'pf-up' : 'pf-down'}>
              {' '}
              {delta > 0 ? '↑' : '↓'}
              {format(Math.abs(delta), 2)}
            </strong>
          )}
        </small>
      )}
    </>
  )
}

function advice(row, compared) {
  const { current, previous, movement, clicksDelta } = row
  if (!current) return 'Không thấy kỳ này. Kiểm tra bộ lọc và phạm vi dữ liệu.'
  if (compared && !previous) return 'Mới thấy trong bảng. Theo dõi thêm một kỳ.'
  if (clicksDelta < 0) {
    if (movement < 0) return 'Mất hạng và lượt nhấp. Rà soát ý định tìm kiếm, nội dung và đối thủ.'
    if (current.ctr != null && previous.ctr != null && current.ctr < previous.ctr)
      return 'CTR giảm. Đối chiếu tiêu đề và đoạn mô tả với truy vấn.'
    if (
      current.impressions != null &&
      previous.impressions != null &&
      current.impressions < previous.impressions
    )
      return 'Hiển thị giảm. Kiểm tra nhu cầu theo mùa và tình trạng lập chỉ mục.'
    return 'Lượt nhấp giảm. Kiểm tra các truy vấn đóng góp nhiều nhất.'
  }
  if (clicksDelta > 0) return 'Lượt nhấp tăng. Xác định và giữ phần nội dung đang hiệu quả.'
  if (current.position != null && current.position <= 3)
    return 'Vị trí mạnh. Duy trì nội dung và liên kết nội bộ.'
  if (current.position > 10 && current.position <= 30)
    return 'Gần Top 10. Xem lại mức độ đáp ứng truy vấn và liên kết nội bộ.'
  return 'Đối chiếu truy vấn, trang đích và ý định tìm kiếm.'
}

function PerformanceRow({ row, compared, collision, page }) {
  const [limit, setLimit] = useState(0)
  const more = row.members.length > 0
  const cells = (item) =>
    fields.map(([field]) => (
      <td key={field}>
        <Metric row={item} field={field} compared={compared} />
      </td>
    ))
  return (
    <>
      <tr>
        <td>
          {more ? (
            <button className="pf-item" aria-expanded={!!limit} onClick={() => setLimit(limit ? 0 : 10)}>
              {limit ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              <b>{row.name}</b>
            </button>
          ) : (
            <b>{row.name}</b>
          )}
          {row.winner && (
            <small>
              {page ? 'Từ khóa' : `${row.activeCount} URL`} · dẫn đầu: {row.winner}
            </small>
          )}
        </td>
        {cells(row)}
        <td className="pf-advice">
          {collision
            ? 'Kiểm tra các URL có cùng ý định trước khi hợp nhất nội dung.'
            : advice(row, compared)}
        </td>
      </tr>
      {row.members.slice(0, limit).map((item) => (
        <tr className="pf-detail" key={item.key}>
          <td>{item.name}</td>
          {cells(item)}
          <td className="pf-advice">{advice(item, compared)}</td>
        </tr>
      ))}
      {limit > 0 && limit < row.members.length && (
        <tr>
          <td colSpan="6">
            <button className="text-btn" onClick={() => setLimit(limit + 20)}>
              Xem thêm ({format(row.members.length - limit)})
            </button>
          </td>
        </tr>
      )}
    </>
  )
}

function RankFilter({ value, change, compared, live = false }) {
  return (
    <select aria-label="Lọc thứ hạng" value={value} onChange={(e) => change(e.target.value)}>
      <option value="">Tất cả vị trí</option>
      {[3, 10, 30].map((rank) => (
        <option key={rank} value={rank}>
          Top {rank}
        </option>
      ))}
      {compared && (
        <>
          <option value="up">Tăng hạng</option>
          <option value="down">Giảm hạng</option>
          {!live && <option value="lost">Rời Top 30</option>}
          <option value="missing">Không thấy kỳ này</option>
        </>
      )}
    </select>
  )
}

const tabs = [
  ['queries', 'Từ khóa'],
  ['pages', 'Trang'],
  ['top', 'Top 30'],
  ['collisions', 'Ăn thịt từ khóa'],
  ['declines', 'Nội dung giảm'],
  ['emerging', 'Từ khóa đang lên'],
]
const explain = {
  queries: 'Xếp theo lượt nhấp. Một truy vấn được nhóm riêng theo từng tên miền.',
  pages: 'Xếp theo lượt nhấp. Mở một URL để xem các truy vấn đóng góp.',
  top: 'Vị trí trung bình trong dữ liệu Search Console, không phải thứ hạng trực tiếp. “Rời Top 30” cần số đo của cả hai kỳ.',
  collisions:
    'Cùng truy vấn có tín hiệu trên nhiều URL của một tên miền trong kỳ này. Đây là dấu hiệu cần kiểm tra, không phải kết luận hai trang gây hại.',
  declines:
    'Trang mất lượt nhấp nhiều nhất trước. Trang vắng trong bảng không bị tính là mất toàn bộ lượt nhấp.',
  emerging: 'Truy vấn tăng lượt nhấp hoặc mới xuất hiện trong bảng, không nhất thiết mới trên Google.',
}
const pageSize = 20

function Explorer({ data }) {
  const [tab, setTab] = useState(data.grain === 'pages' ? 'pages' : 'queries')
  const [range, setRange] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const page = tab === 'pages' || tab === 'declines' || (tab === 'top' && data.grain === 'pages')
  const list = data[tab] || (page ? data.pages : data.queries)
  const term = queryKey(search)
  const matches = (row) => queryKey(row.name).includes(term)
  const filtered = list.filter(
    (row) => inRank(row, range) && (!term || matches(row) || row.members.some(matches)),
  )
  if (tab === 'top')
    filtered.sort((a, b) => (a.current?.position ?? Infinity) - (b.current?.position ?? Infinity))
  const missing =
    tab === 'collisions' && data.grain !== 'pairs'
      ? 'Cần bảng Query × Page để xác minh nhiều URL cho cùng một truy vấn.'
      : page && data.grain === 'queries'
        ? 'Bảng chưa có cột Page. Nhập Top pages hoặc Query × Page.'
        : !page && data.grain === 'pages'
          ? 'Bảng chưa có cột Query. Nhập Top queries hoặc Query × Page.'
          : !data.compared && ['declines', 'emerging'].includes(tab)
            ? 'Cần thêm bảng kỳ trước để so sánh.'
            : ''
  return (
    <section className="panel pf-results">
      <div className="pf-tabs" role="group" aria-label="Góc nhìn hiệu suất">
        {tabs.map(([id, name]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id)
              setOffset(0)
              setSearch('')
              setRange(id === 'top' ? '30' : '')
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {missing ? (
        <p className="pf-empty">{missing}</p>
      ) : (
        <>
          <div className="pf-controls row spread">
            <input
              type="search"
              placeholder="Tìm từ khóa hoặc URL"
              aria-label="Tìm từ khóa hoặc URL"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setOffset(0)
              }}
            />
            <RankFilter
              value={range}
              compared={data.compared}
              change={(value) => {
                setRange(value)
                setOffset(0)
              }}
            />
            <span role="status">
              {format(filtered.length)} {page ? 'trang' : 'từ khóa'}
            </span>
          </div>
          <p className="pf-caption">{explain[tab]}</p>
          {filtered.length ? (
            <div className="horizontal">
              <table>
                <thead>
                  <tr>
                    <th>{page ? 'Trang' : 'Từ khóa'}</th>
                    {fields.map(([id, name]) => (
                      <th key={id}>{name}</th>
                    ))}
                    <th>Nhận định</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(offset, offset + pageSize).map((row) => (
                    <PerformanceRow
                      key={`${tab}:${row.key}`}
                      row={row}
                      compared={data.compared}
                      page={page}
                      collision={tab === 'collisions'}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="pf-empty">Không có dữ liệu phù hợp.</p>
          )}
          {filtered.length > pageSize && (
            <div className="row spread pf-end">
              <button className="btn" disabled={!offset} onClick={() => setOffset(offset - pageSize)}>
                Trước
              </button>
              <span>
                {offset + 1}–{Math.min(offset + pageSize, filtered.length)} / {format(filtered.length)}
              </span>
              <button
                className="btn"
                disabled={offset + pageSize >= filtered.length}
                onClick={() => setOffset(offset + pageSize)}
              >
                Sau
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function Report({ report, addPrevious, busy }) {
  const { current, previous, data, source } = report
  const excluded = (current.excluded || 0) + (previous?.excluded || 0)
  return (
    <>
      <section className="panel pf-report">
        <div className="row spread">
          <h3>{current.sample ? 'Dữ liệu minh họa · không phải số liệu thật' : source} · Mỹ</h3>
          <div className="row">
            {!current.sample && !previous && (
              <FileButton accept=".csv,.tsv,.txt" disabled={busy} choose={addPrevious}>
                Thêm kỳ trước
              </FileButton>
            )}
            <button
              className="btn"
              onClick={() =>
                download(
                  performanceCSV(current.rows, current.sample),
                  `ranklens-${current.sample ? 'sample' : 'gsc'}-us-${current.end || day()}.csv`,
                )
              }
            >
              <Download size={15} />
              Xuất CSV kỳ này
            </button>
          </div>
        </div>
        <p>
          {[current, previous].map(
            (period, i) =>
              period && (
                <span key={i}>
                  {i ? ' · Kỳ trước' : 'Kỳ này'}
                  {period.start && ` ${period.start} → ${period.end}`}: {format(period.rows.length)} dòng
                </span>
              ),
          )}
        </p>
        <div className="pf-summary">
          {fields.map(([field, name]) => (
            <div key={field}>
              <small>{name}</small>
              <Metric field={field} row={data} compared={data.compared} />
            </div>
          ))}
        </div>
        {(current.capped || previous?.capped) && (
          <p className="pf-warn">Đã chạm giới hạn 50.000 dòng/kỳ. Kết quả có thể thiếu truy vấn.</p>
        )}
        {!current.sample && (!current.filtered || (previous && !previous.filtered)) && (
          <p>Không có cột Country ở ít nhất một bảng. Hãy chắc chắn dữ liệu đã được lọc theo Mỹ.</p>
        )}
        {!!excluded && <p>Đã loại {format(excluded)} dòng không xác định là Mỹ.</p>}
        <p>
          Chỉ tính các dòng có trong bảng. GSC có thể ẩn truy vấn hoặc giới hạn kết quả. Vị trí TB tính theo
          lượt hiển thị, không phải thứ hạng trực tiếp. Dấu — là thiếu dữ liệu.
        </p>
        {data.grain === 'pairs' && (
          <p>
            Chọn tên để mở chi tiết. Dẫn đầu theo lượt nhấp, sau đó là hiển thị và vị trí. Tổng theo trang
            có thể khác tổng của thuộc tính.
          </p>
        )}
      </section>
      <Explorer data={data} />
      <p className="pf-hint">
        Xuất CSV kỳ này và nhập vào ô “Kỳ trước” ở lần đo tiếp theo. Không lưu dữ liệu khi tải lại trang.
      </p>
    </>
  )
}

function SerpTable({ current, previous }) {
  const [selected, select] = useState(0)
  const [range, setRange] = useState('')
  const [search, setSearch] = useState('')
  const result = current.results[selected] || current.results[0]
  const { compared, rows } = serpMovements(result, previous)
  const shown = rows.filter(
    (row) => inRank(row, range) && row.name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <section className="panel pf-results">
      <div className="pf-controls row">
        <select
          aria-label="Từ khóa đã đo"
          value={selected}
          onChange={(e) => {
            select(+e.target.value)
            setRange('')
          }}
        >
          {current.results.map((word, i) => (
            <option key={word.query} value={i}>
              {word.query}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Lọc URL"
          placeholder="Lọc URL hoặc tên miền"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <RankFilter compared={compared} value={range} change={setRange} live />
      </div>
      <p className="pf-caption">
        {result.items.length}/30 kết quả tự nhiên trả về · Gộp URL trùng theo thứ hạng tốt nhất. Vắng mặt
        không nhất thiết là mất hạng.
      </p>
      {previous && !compared && <p className="pf-caption">Bản lưu trước chưa có từ khóa này.</p>}
      {shown.length ? (
        <div className="horizontal">
          <table>
            <thead>
              <tr>
                <th>URL</th>
                <th>Hạng trước</th>
                <th>Hạng hiện tại</th>
                <th>Biến động</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.key}>
                  <td>{row.name}</td>
                  <td>{format(row.previous?.position)}</td>
                  <td>
                    <b>{format(row.current?.position)}</b>
                  </td>
                  <td className={row.movement > 0 ? 'pf-up' : row.movement < 0 ? 'pf-down' : ''}>
                    {!compared
                      ? '—'
                      : !row.previous
                        ? 'Mới thấy'
                        : !row.current
                          ? 'Không thấy'
                          : row.movement > 0
                            ? `↑ ${row.movement}`
                            : row.movement < 0
                              ? `↓ ${-row.movement}`
                              : 'Giữ hạng'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="pf-empty">Không có URL phù hợp.</p>
      )}
    </section>
  )
}

function Serp({ snapshots, setSnapshots, words, setWords, run, busy }) {
  const [consent, setConsent] = useState(false)
  const { current, previous, failed } = snapshots
  function add(id, snapshot, failures = 0) {
    const next = { ...snapshots, [id]: snapshot, failed: id === 'current' ? failures : failed }
    if (next.current && next.previous && next.current.capturedAt <= next.previous.capturedAt)
      throw new Error('Kỳ trước phải được đo sớm hơn kỳ này. Hãy kiểm tra hai bản lưu.')
    setSnapshots(next)
  }
  function restore(id, file) {
    run(async () => {
      if (file.size > 1024 * 1024) throw new Error('Bản lưu Top 30 vượt quá 1 MB.')
      let snapshot
      try {
        snapshot = JSON.parse(await file.text())
      } catch {
        throw new Error('Cần bản lưu Top 30 định dạng JSON.')
      }
      add(id, readSerp(snapshot))
    })
  }
  const lookup = () => {
    setConsent(false)
    run(async () => {
      const keywords = manualKeywords(
        words
          .split(/\r?\n/)
          .map((word) => word.trim())
          .filter(Boolean),
      )
      const data = await request('serp', { keywords })
      add('current', readSerp(data.snapshot), data.failed)
    })
  }
  return (
    <>
      <section className="panel pf-form">
        <h2>Top 30 Google · Mỹ</h2>
        <p>
          Vị trí tự nhiên tại thời điểm đo trên google.com · tiếng Anh · máy tính. Không dùng vị trí trung
          bình của Search Console.
        </p>
        {!offline() && (
          <div className="pf-grid">
            <label>
              <b>Từ khóa công khai</b>
              <textarea
                value={words}
                rows="3"
                spellCheck={false}
                disabled={busy}
                placeholder="Mỗi dòng một từ khóa, tối đa 3 dòng"
                onChange={(e) => {
                  setWords(e.target.value)
                  setConsent(false)
                }}
              />
            </label>
            <div className="pf-consent">
              <label className="row">
                <input
                  type="checkbox"
                  checked={consent}
                  disabled={busy}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                Tôi đồng ý gửi riêng các từ khóa tự nhập đến DataForSEO và chịu phí cho từng từ khóa. Không
                gửi tệp, URL hoặc dữ liệu GSC.
              </label>
              <button className="btn primary" disabled={!consent || busy || !words.trim()} onClick={lookup}>
                Tra cứu có tính phí
              </button>
            </div>
          </div>
        )}
        <div className="row pf-end">
          {['current', 'previous'].map((id) => (
            <FileButton key={id} accept=".json" disabled={busy} choose={(file) => restore(id, file)}>
              Nhập JSON kỳ {id === 'current' ? 'này' : 'trước'}
            </FileButton>
          ))}
          {current && (
            <button
              className="btn"
              onClick={() =>
                download(
                  JSON.stringify(current),
                  `ranklens-top30-us-${current.capturedAt.slice(0, 10)}.json`,
                  'application/json',
                )
              }
            >
              <Download size={15} />
              Lưu JSON kỳ này
            </button>
          )}
        </div>
        <p>
          {current ? `Kỳ này: ${dateTime(current.capturedAt)}. ` : ''}
          {previous ? `Kỳ trước: ${dateTime(previous.capturedAt)}. ` : ''}
          Dùng bản lưu JSON để so sánh cùng truy vấn ở hai thời điểm. Việc nhập tệp không gọi API.
        </p>
        {!!failed && (
          <p className="pf-warn">
            Không có kết quả cho {failed} từ khóa. Kiểm tra chi phí trước khi thử lại.
          </p>
        )}
      </section>
      {current && (
        <SerpTable key={current.capturedAt + previous?.capturedAt} current={current} previous={previous} />
      )}
    </>
  )
}

const emptyDraft = { current: '', previous: '' }

export function Performance({ visible, onRows }) {
  const [live, setLive] = useState(false)
  const [report, setReport] = useState(null)
  const [draft, setDraft] = useState(emptyDraft)
  const [snapshots, setSnapshots] = useState({})
  const [words, setWords] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!visible) return null

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  function apply({ current, previous }, source) {
    if (previous?.rows.length && !!current.sample !== !!previous.sample)
      throw new Error('Không so sánh dữ liệu minh họa với dữ liệu thật.')
    const data = analyzePerformance(current.rows, previous?.rows)
    setReport({ data, current, previous, source })
    setDraft(emptyDraft)
    onRows?.(current.sample ? [] : current.rows)
  }
  function clear() {
    setError('')
    if (live) {
      setWords('')
      setSnapshots({})
    } else {
      setReport(null)
      setDraft(emptyDraft)
      onRows?.([])
    }
  }
  const hasData = live
    ? words || snapshots.current || snapshots.previous
    : report || draft.current || draft.previous
  return (
    <div className="pf">
      <div className="pf-head row spread">
        <div>
          <h1>Hiệu suất Google</h1>
          <p>Theo dõi thứ hạng tại Mỹ, tìm trang giảm lượt nhấp và truy vấn cạnh tranh.</p>
        </div>
        {!live && !hasData && (
          <button
            className="btn"
            disabled={busy}
            onClick={() => run(() => apply(samplePerformance(), 'Minh họa'))}
          >
            Xem ví dụ hai kỳ
          </button>
        )}
        {hasData && (
          <button className="btn" disabled={busy} onClick={clear}>
            <X size={16} />
            Xóa dữ liệu {live ? 'Top 30' : 'GSC'}
          </button>
        )}
      </div>
      <div className="pf-source row" role="group" aria-label="Nguồn hiệu suất">
        <button
          disabled={busy}
          aria-pressed={!live}
          onClick={() => {
            setLive(false)
            setError('')
          }}
        >
          Search Console
        </button>
        <button
          disabled={busy}
          aria-pressed={live}
          onClick={() => {
            setLive(true)
            setError('')
          }}
        >
          Top 30 trực tiếp
        </button>
      </div>
      {busy && (
        <p className="row pf-hint" role="status">
          <LoaderCircle className="spin" size={16} />
          Đang xử lý dữ liệu…
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {live ? (
        <Serp {...{ snapshots, setSnapshots, words, setWords, busy, run }} />
      ) : report ? (
        <Report
          report={report}
          busy={busy}
          addPrevious={(file) =>
            run(async () =>
              apply({ current: report.current, previous: await localPeriod(file) }, report.source),
            )
          }
        />
      ) : (
        <ImportPeriods {...{ draft, setDraft, busy, run, apply }} />
      )}
    </div>
  )
}
