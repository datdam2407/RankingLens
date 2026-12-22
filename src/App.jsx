import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  CircleHelp,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileUp,
  History,
  KeyRound,
  Moon,
  ScanLine,
  Scale,
  Sun,
  ChevronDown,
  TriangleAlert,
  X,
  Printer,
  LoaderCircle,
} from 'lucide-react'
import { Banner } from './Banner'
import { Compare } from './Compare'
import { Dashboard } from './Dashboard'
import { Keywords, ImportCSV, KeywordDetail } from './Keywords'
import { Dialog, Scoring, Technical, Guide, HTMLUpload, HistoryList, Printable } from './Details'
import { enrichKeywords } from '../shared/keywords'
import { example } from './example'
import { requestReport } from './analyze'
import { sourceLabels, exportReport } from './report'
import './App.css'

function Header({ page, navigate, open }) {
  const [dark, setDark] = useState(false)
  return (
    <header className="masthead">
      <div className="wrap row">
        <button className="brand" onClick={() => navigate('audit')}>
          <img width="36" height="36" src="/favicon.svg" alt="" />
          RankLens
        </button>
        <nav aria-label="Điều hướng chính">
          <button aria-current={page === 'audit' ? 'page' : undefined} onClick={() => navigate('audit')}>
            <ScanLine />
            Kiểm tra SEO
          </button>
          <button aria-current={page === 'compare' ? 'page' : undefined} onClick={() => navigate('compare')}>
            <Scale />
            So sánh
          </button>
          <button
            aria-current={page === 'keywords' ? 'page' : undefined}
            onClick={() => navigate('keywords')}
          >
            <KeyRound />
            Từ khóa
          </button>
          <button onClick={() => open('history')}>
            <History />
            Lịch sử
          </button>
          <button className="nav-html" onClick={() => open('upload')}>
            <FileUp />
            Nhập HTML
          </button>
        </nav>
        <div className="utilities row">
          <button className="guide-btn" aria-label="Hướng dẫn" onClick={() => open('guide')}>
            <CircleHelp size={18} />
            <span>Hướng dẫn</span>
          </button>
          <button
            className="icon-btn"
            aria-label={dark ? 'Chế độ sáng' : 'Chế độ tối'}
            onClick={() => {
              document.documentElement.dataset.theme = dark ? 'light' : 'dark'
              setDark(!dark)
            }}
          >
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </button>
        </div>
      </div>
    </header>
  )
}

function Export({ report }) {
  const [expanded, setExpanded] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    const click = (e) => {
      if (!ref.current?.contains(e.target)) setExpanded(false)
    }
    const key = (e) => {
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('pointerdown', click)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', click)
      window.removeEventListener('keydown', key)
    }
  }, [])
  return (
    <div ref={ref} className="export">
      <button
        className="btn"
        aria-expanded={expanded}
        aria-label="Xuất báo cáo"
        onClick={() => setExpanded(!expanded)}
      >
        <Download size={16} />
        <span>Xuất báo cáo</span>
        <ChevronDown size={14} />
      </button>
      {expanded && (
        <div className="export-menu panel">
          {[
            ['checks', FileSpreadsheet, 'Kiểm tra SEO · CSV'],
            ['keywords', KeyRound, 'Từ khóa US · CSV 14 cột'],
            ['json', FileJson, 'Báo cáo đầy đủ · JSON'],
            ['print', Printer, 'In / Lưu PDF'],
          ].map(([kind, Icon, title]) => (
            <button
              key={kind}
              onClick={() => {
                setExpanded(false)
                exportReport(report, kind)
              }}
            >
              <Icon size={16} />
              {title}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const dialogTitles = {
  scoring: 'Cách tính điểm SEO',
  guide: 'Hướng dẫn sử dụng',
  history: 'Lịch sử kiểm tra',
  technical: 'Chi tiết kỹ thuật',
  upload: 'Kiểm tra tệp HTML',
  import: 'Nhập dữ liệu từ khóa Mỹ',
}
function App() {
  const [page, setPage] = useState('audit')
  const [report, setReport] = useState(example)
  const [url, setUrl] = useState('')
  const [history, setHistory] = useState([])
  const [modal, open] = useState(null)
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const controller = useRef(null)
  const close = () => open(null)
  const pickKeyword = (i) => {
    setIndex(i)
    open('group')
  }
  function navigate(tab) {
    close()
    if (tab === 'compare') cancel()
    setPage(tab)
    setError('')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  function cancel() {
    controller.current?.abort()
    controller.current = null
    setLoading(false)
  }
  function restore(r) {
    cancel()
    setReport(r)
    setUrl(r.url)
    navigate('audit')
  }
  async function scan(target, html) {
    cancel()
    navigate('audit')
    setUrl(target)
    if (!target.trim()) {
      setError('Vui lòng nhập địa chỉ trang cần kiểm tra.')
      return
    }
    const abort = new AbortController()
    controller.current = abort
    setLoading(true)
    try {
      const result = await requestReport(target, html, abort.signal)
      if (controller.current !== abort) return
      if (result.error) {
        setError(result.error)
        return
      }
      setReport(result)
      setUrl(result.url)
      setHistory((items) => [result, ...items].slice(0, 15))
    } catch (err) {
      if (err.name !== 'AbortError') setError('Mất kết nối đến bộ kiểm tra. Hãy thử lại sau.')
    } finally {
      if (controller.current === abort) setLoading(false)
    }
  }
  function importKeywords(queries, name) {
    const base = report.base || report
    const next = name
      ? { ...base, groups: enrichKeywords(base.groups, queries), queries, imported: name, base }
      : base
    setReport(next)
    setHistory((items) => items.map((item) => (item.time === report.time ? next : item)))
    navigate('keywords')
  }
  const changingUrl = (url.trim() || report.source !== 'example') && url.trim() !== report.url
  return (
    <>
      <Header page={page} navigate={navigate} open={open} />
      <main className="wrap workspace">
        <Compare history={history} visible={page === 'compare'} showReport={restore} />
        {page !== 'compare' && (
          <>
            {page === 'audit' ? (
              <Banner
                url={url}
                onChange={(v) => {
                  setUrl(v)
                  setError('')
                }}
                onSubmit={() => (location.protocol === 'file:' ? open('upload') : scan(url))}
                loading={loading}
              />
            ) : (
              <button className="text-btn back" onClick={() => navigate('audit')}>
                <ArrowLeft size={16} />
                Về báo cáo SEO
              </button>
            )}
            {error && (
              <div className="notice blocking row" role="alert">
                <TriangleAlert size={20} />
                <span>{error}</span>
                <button className="text-btn" onClick={() => open('upload')}>
                  Nhập HTML
                </button>
                <button className="icon-btn" aria-label="Đóng thông báo" onClick={() => setError('')}>
                  <X size={16} />
                </button>
              </div>
            )}
            {loading ? (
              <div className="scanning panel" role="status">
                <LoaderCircle className="spin" size={34} />
                <h2>Đang kiểm tra URL</h2>
                <p>{url}</p>
                <p className="muted">Đọc HTML, đối chiếu DOM và đánh giá 8 nhóm tiêu chí…</p>
                <button className="btn" onClick={cancel}>
                  Hủy kiểm tra
                </button>
              </div>
            ) : (
              <>
                <div className="row spread result-top">
                  <div className="row result-title">
                    {page === 'audit' ? <h2>Kết quả phân tích</h2> : <h1>Từ khóa tại Mỹ</h1>}
                    <button
                      className="source-tag"
                      title="Xem nguồn dữ liệu"
                      onClick={() => open('technical')}
                    >
                      {sourceLabels[report.source]}
                    </button>
                  </div>
                  <div className="row toolbar">
                    {page === 'audit' && (
                      <button
                        className="btn details-btn"
                        aria-label="Chi tiết kỹ thuật"
                        onClick={() => open('technical')}
                      >
                        <FileCode2 size={16} />
                        <span>Chi tiết kỹ thuật</span>
                      </button>
                    )}
                    <Export report={report} />
                  </div>
                </div>
                {(page === 'keywords' || changingUrl || error || report.requestedUrl !== report.url) && (
                  <p className="current-url">
                    Báo cáo cho <b>{report.url}</b>
                  </p>
                )}
                {page === 'audit' ? (
                  <Dashboard
                    key={report.time}
                    report={report}
                    open={open}
                    pickKeyword={pickKeyword}
                    showKeywords={() => navigate('keywords')}
                  />
                ) : (
                  <Keywords
                    report={report}
                    open={open}
                    pickKeyword={pickKeyword}
                    clearImport={() => importKeywords(null, null)}
                  />
                )}
                <div className="bottom-line row spread">
                  <span>RankLens · Kiểm tra từng URL</span>
                  <button className="text-btn" onClick={() => open('upload')}>
                    <FileUp size={15} />
                    Kiểm tra tệp HTML
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </main>
      {modal && (
        <Dialog
          key={modal}
          title={modal === 'group' ? report.groups[index]?.primary : dialogTitles[modal]}
          close={close}
        >
          {modal === 'guide' && <Guide open={open} />}
          {modal === 'scoring' && <Scoring report={report} />}
          {modal === 'technical' && <Technical report={report} />}
          {modal === 'group' && report.groups[index] && <KeywordDetail group={report.groups[index]} />}
          {modal === 'import' && <ImportCSV report={report} onImport={importKeywords} />}
          {modal === 'upload' && <HTMLUpload url={url} onScan={scan} />}
          {modal === 'history' && (
            <HistoryList
              items={history}
              restore={restore}
              remove={(time) => setHistory((items) => items.filter((item) => item.time !== time))}
            />
          )}
        </Dialog>
      )}
      {page !== 'compare' && <Printable report={report} />}
    </>
  )
}
export default App
