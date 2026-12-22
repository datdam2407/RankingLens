import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChartNoAxesColumn,
  Check,
  Download,
  FileCode,
  History,
  LoaderCircle,
  Plus,
  RotateCcw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from 'lucide-react'
import { Dialog, HTMLUpload } from './Details'
import { requestReport } from './analyze'
import { demoSites } from './example'
import { benchmark, scanSites, maxSites, parseList, siteLabel, targets } from '../shared/compare'
import { pillars, download, sourceLabels, statusInfo } from './report'
import { KeywordComparison } from './KeywordComparison'
import { comparisonCSV } from '../shared/competitiveKeywords'
import './Compare.css'

const emptyRows = () => Array.from({ length: 3 }, () => ({ url: '' }))
const letter = (i) => String.fromCharCode(65 + i)
function Intro({ demo }) {
  return (
    <div className="compare-intro row spread">
      <div>
        <h1>So sánh SEO</h1>
        <p>Đối chiếu 2–6 trang, tìm lợi thế và cơ hội từ khóa tại Mỹ.</p>
      </div>
      <button className="btn" onClick={demo}>
        <ChartNoAxesColumn size={17} /> Xem ví dụ
      </button>
    </div>
  )
}

function Matrix({ comparison, showReport }) {
  const [selected, setSelected] = useState(0)
  const { results, count, coverage } = comparison
  const active = results[selected] || results[0]
  function cells(scores) {
    const best = Math.max(...scores.filter(Number.isFinite))
    const highlight = scores.some((score) => score != null && score < best)
    return scores.map((score, index) => (
      <td key={index} className={highlight && score === best ? 'leader' : ''}>
        {score == null ? (
          '—'
        ) : (
          <div className="score-cell">
            <span className="score-line">
              <i style={{ width: `${score}%` }} />
            </span>
            <b>{score}</b>
          </div>
        )}
      </td>
    ))
  }
  return (
    <>
      <section className="panel compare-matrix">
        <div className="panel-top row spread">
          <h3>Điểm trên {count} tiêu chí chung</h3>
          <button
            className="text-btn"
            onClick={() =>
              download(
                comparisonCSV(
                  comparison,
                  pillars.map((p) => p[0]),
                ),
                'ranklens-seo-comparison.csv',
              )
            }
          >
            <Download size={15} /> Xuất CSV
          </button>
        </div>
        <div className="horizontal">
          <table>
            <thead>
              <tr>
                <th>Nhóm tiêu chí</th>
                {results.map(({ site, measured }) => (
                  <th key={site.url}>
                    <button onClick={() => showReport(site.report)} title={`Xem báo cáo ${site.url}`}>
                      {siteLabel(site.url)} <ArrowRight size={13} />
                    </button>
                    <small>
                      {sourceLabels[site.report.source]} · {measured} đã đo
                    </small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="aggregate">
                <th>Tổng điểm / 100</th>
                {cells(results.map((r) => r.score))}
              </tr>
              {pillars.map(([title, Icon], i) => (
                <tr key={title}>
                  <th>
                    <span className="row">
                      <Icon size={16} />
                      {title} <small>({coverage[i]})</small>
                    </span>
                  </th>
                  {cells(results.map((r) => r.pillars[i].score))}
                </tr>
              ))}
              <tr>
                <th>Điểm kiểm tra riêng</th>
                {results.map((r) => (
                  <td key={r.site.url}>{r.site.report.score ?? '—'}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="compare-note">
          Chỉ so các tiêu chí đo được ở tất cả URL hợp lệ. Giữ nguyên giới hạn điểm. Màu xanh đánh dấu bên dẫn
          đầu; “—” là chưa đo. Đây không phải thứ hạng Google.
        </div>
        {results.map((r) =>
          r.gates.map((g) => (
            <p className="gate-note" key={r.site.url + g}>
              {siteLabel(r.site.url)} · {g}
            </p>
          )),
        )}
      </section>
      <section className="panel">
        <div className="panel-top row spread">
          <h3>Điểm mạnh & việc cần làm</h3>
          <select
            className="btn site-choice"
            aria-label="Trang cần phân tích"
            value={selected}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {results.map(({ site }, i) => (
              <option key={site.url} value={i}>
                {siteLabel(site.url)}
              </option>
            ))}
          </select>
        </div>
        <div className="insights" key={active.site.url}>
          <div>
            <h4 className="row">
              <Check size={18} /> Làm tốt hơn ít nhất một bên
            </h4>
            {!active.strengths.length && <p>Không có tiêu chí đạt riêng biệt trong phần đã đo.</p>}
            {active.strengths.map((c) => (
              <details key={c.id}>
                <summary>{c.title}</summary>
                <p>{c.evidence}</p>
                <p>{pillars[c.pillar][0]}</p>
              </details>
            ))}
          </div>
          <div>
            <h4 className="row">
              <TriangleAlert size={16} /> Có thể học từ đối thủ
            </h4>
            {!active.actions.length && <p>Không có tiêu chí cần cải thiện mà bên khác đã đạt.</p>}
            {active.actions.map((c, i) => (
              <details key={c.id} open={i === 0}>
                <summary>
                  {c.title} · {statusInfo[c.status][0]}
                </summary>
                <p>{c.evidence}</p>
                <p>
                  <b>Đã đạt:</b> {c.better.join(', ')}
                </p>
                <p>{c.fix}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

export function Compare({ history, showReport, visible }) {
  const [rows, setRows] = useState(emptyRows)
  const [sites, setSites] = useState([])
  const [tab, setTab] = useState('seo')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)
  const [modal, setModal] = useState(null)
  const running = useRef(null)
  const offline = location.protocol === 'file:'
  const demo = sites.some((s) => s.demo)
  const comparison = benchmark(sites)
  useEffect(() => () => running.current?.abort(), [])
  useEffect(() => {
    if (!visible) running.current?.abort()
  }, [visible])
  if (!visible) return null
  function patch(i, value) {
    setRows((prev) => prev.map((r, n) => (i === n ? value : r)))
    setError('')
  }
  function paste(event, i) {
    const inputs = parseList(event.clipboardData.getData('text'))
    if (inputs.length < 2) return
    event.preventDefault()
    if (inputs.length + i > maxSites) {
      setError('Tối đa 6 URL mỗi lần.')
      return
    }
    const copy = [...rows]
    inputs.forEach((url, n) => {
      copy[i + n] = { url }
    })
    setRows(copy)
    setError('')
  }
  function stop() {
    running.current?.abort()
    running.current = null
    setProgress(null)
  }
  function reset(clear = false) {
    stop()
    setError('')
    setSites([])
    setModal(null)
    setTab('seo')
    if (clear) setRows(emptyRows())
  }
  function begin() {
    const c = new AbortController()
    running.current = c
    return c
  }
  async function attach(i, url, html) {
    const controller = begin()
    setModal(null)
    setProgress('Đang kiểm tra mã HTML…')
    try {
      const report = await requestReport(url, html, controller.signal)
      if (controller.signal.aborted) return
      if (report.error) setError(report.error)
      else patch(i, { url: report.url, report })
    } catch {
      if (!controller.signal.aborted) setError('Không thể đọc HTML.')
    } finally {
      if (running.current === controller) stop()
    }
  }
  async function run(onlyKeywords = false) {
    setError('')
    let inputs
    try {
      inputs = targets(rows)
    } catch (err) {
      setError(err.message)
      return
    }
    if (onlyKeywords) {
      setSites(
        inputs.map((row) => ({
          ...row,
          queries: row.report?.queries || [],
          sourceLabel: row.report?.queries?.length ? 'Báo cáo · URL' : '',
        })),
      )
      setTab('keywords')
      return
    }
    if (offline && inputs.some((row) => !row.report)) {
      setError(
        'Bản ngoại tuyến cần gắn HTML hoặc báo cáo đã kiểm tra cho từng URL. Bạn cũng có thể chỉ so từ khóa.',
      )
      return
    }
    const controller = begin()
    const update = (n) => setProgress(`Đã phân tích ${n}/${inputs.length} trang`)
    update(0)
    try {
      const result = await scanSites(
        inputs,
        (url, signal) => requestReport(url, undefined, signal, true),
        controller.signal,
        update,
      )
      if (!controller.signal.aborted) {
        setSites(result)
        setTab('seo')
      }
    } catch {
      if (!controller.signal.aborted) setError('Không thể hoàn tất so sánh.')
    } finally {
      if (running.current === controller) stop()
    }
  }
  if (progress)
    return (
      <section className="scanning panel">
        <LoaderCircle className="spin" size={32} />
        <h2 role="status">{progress}</h2>
        <button onClick={stop} className="btn">
          Hủy
        </button>
      </section>
    )
  if (!sites.length)
    return (
      <div className="compare-page">
        <Intro
          demo={() => {
            setSites(demoSites())
            setTab('seo')
          }}
        />
        <form
          className="panel compare-setup"
          onSubmit={(e) => {
            e.preventDefault()
            run()
          }}
        >
          <div className="panel-top row spread">
            <h3>Website cần so sánh</h3>
            <button className="text-btn" type="button" onClick={() => reset(true)}>
              <RotateCcw size={14} />
              Nhập lại
            </button>
          </div>
          <p className="compare-note">
            Mỗi dòng một URL, hoặc dán nhiều URL cách nhau bằng dấu xuống dòng hay “vs”. So sánh đúng trang
            nhập, không đại diện toàn bộ tên miền.
          </p>
          {rows.map(({ url, report }, i) => (
            <div className="compare-input" key={i}>
              <div className="site-field">
                <span>{letter(i)}</span>
                <input
                  type="text"
                  aria-label={`Website ${letter(i)}`}
                  placeholder={i === 0 ? 'https://website-cua-ban.com/' : 'https://website-doi-chieu.com/'}
                  autoComplete="off"
                  spellCheck="false"
                  value={url}
                  onPaste={(e) => paste(e, i)}
                  onChange={(e) => patch(i, { url: e.target.value })}
                />
                {report && (
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => patch(i, { url })}
                    title="Gỡ báo cáo"
                  >
                    {sourceLabels[report.source]} <X size={14} />
                  </button>
                )}
              </div>
              <div className="row site-options">
                <button type="button" className="btn" onClick={() => setModal({ type: 'html', i })}>
                  <FileCode size={15} />
                  HTML
                </button>
                {!!history.length && (
                  <button
                    type="button"
                    className="btn"
                    title="Dùng báo cáo trong phiên"
                    onClick={() => setModal({ type: 'history', i })}
                  >
                    <History size={15} />
                    Lịch sử
                  </button>
                )}
                {rows.length > 2 && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Bỏ trang ${letter(i)}`}
                    onClick={() => setRows(rows.filter((_, n) => i !== n))}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}
          {rows.length < maxSites && (
            <button
              type="button"
              className="text-btn add-site"
              onClick={() => setRows([...rows, { url: '' }])}
            >
              <Plus size={16} />
              Thêm website
            </button>
          )}
          {error && (
            <p role="alert" className="form-error compare-note">
              {error}
            </p>
          )}
          <div className="compare-go row spread">
            <button className="text-btn" type="button" onClick={() => run(true)}>
              Chỉ so từ khóa US <ArrowRight size={15} />
            </button>
            <button type="submit" className="btn primary">
              <Scale size={17} />
              So sánh SEO
            </button>
          </div>
        </form>
        <p className="privacy-caption">
          <ShieldCheck size={18} />
          Không dùng AI. HTML và CSV nhập tay chỉ được xử lý trong thẻ này. Quét trực tuyến chỉ gửi URL công
          khai tới máy chủ kiểm định.
        </p>
        {modal && visible && (
          <Dialog
            title={`${modal.type === 'html' ? 'Nhập HTML' : 'Chọn báo cáo'} · ${letter(modal.i)}`}
            close={() => setModal(null)}
          >
            {modal.type === 'html' ? (
              <HTMLUpload url={rows[modal.i].url} onScan={(url, html) => attach(modal.i, url, html)} />
            ) : (
              history.map((r) => (
                <button
                  key={r.time}
                  className="compare-history"
                  onClick={() => {
                    patch(modal.i, { url: r.url, report: r })
                    setModal(null)
                  }}
                >
                  {siteLabel(r.url)} · {r.score ?? '—'}/100{' '}
                  <small>{new Date(r.time).toLocaleString('vi-VN')}</small>
                </button>
              ))
            )}
          </Dialog>
        )}
      </div>
    )
  return (
    <div className="compare-page">
      <div className="row spread compare-title">
        <div>
          <h1>So sánh {sites.length} trang</h1>
          <p>
            {demo ? 'Ví dụ giả lập · Không phải dữ liệu thực tế' : 'Thị trường Mỹ · Theo từng URL đã nhập'}
          </p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => reset()}>
            <SlidersHorizontal size={16} />
            {demo ? 'Nhập URL' : 'Chỉnh URL'}
          </button>
          {!demo && (
            <button className="btn" onClick={() => reset(true)}>
              Xóa phiên
            </button>
          )}
        </div>
      </div>
      <div className="switcher row">
        <button aria-pressed={tab === 'seo'} onClick={() => setTab('seo')}>
          Điểm mạnh SEO
        </button>
        <button aria-pressed={tab === 'keywords'} onClick={() => setTab('keywords')}>
          Hiệu quả từ khóa US
        </button>
      </div>
      {tab === 'seo' ? (
        <>
          {sites
            .filter((s) => s.error)
            .map((s) => (
              <p className="gate-note" role="alert" key={s.url}>
                <b>{siteLabel(s.url)}</b> · {s.error}
              </p>
            ))}
          {comparison ? (
            <Matrix comparison={comparison} showReport={showReport} />
          ) : (
            <div className="panel empty">
              <h3>Chưa đủ dữ liệu SEO chung</h3>
              <p>
                Cần ít nhất hai trang có tiêu chí cùng đo được. Chỉnh URL để gắn HTML hoặc đối chiếu bảng từ
                khóa độc lập.
              </p>
              {sites
                .filter((s) => s.report)
                .map((s) => (
                  <button key={s.url} className="text-btn" onClick={() => showReport(s.report)}>
                    Xem {siteLabel(s.url)}
                  </button>
                ))}
              <button className="btn" onClick={() => setTab('keywords')}>
                So sánh từ khóa US
              </button>
            </div>
          )}
        </>
      ) : (
        <KeywordComparison sites={sites} setSites={setSites} visible={visible} />
      )}
    </div>
  )
}
