import { useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Info,
  ListChecks,
  Sparkles,
  TriangleAlert,
  X,
  Filter,
  CircleCheck,
  FileCode2,
} from 'lucide-react'
import { pillars, statusInfo, methods, dateTime, sourceLabels } from './report'

function Dial({ score }) {
  const fill =
    score == null
      ? 'none'
      : score < 50
        ? 'var(--bar-bad)'
        : score < 70
          ? 'var(--bar-warn)'
          : 'url(#ring-green)'
  return (
    <div className="dial" aria-label={`Điểm SEO: ${score ?? 'chưa có'} trên 100`}>
      <svg viewBox="0 0 164 164" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="ring-green" x1="1" y1="0" x2="0" y2=".7">
            <stop stopColor="#009a75" />
            <stop offset="1" stopColor="#30d095" />
          </linearGradient>
        </defs>
        <circle cx="82" cy="82" r="71" stroke="var(--track)" strokeWidth="13" />
        {score > 0 && (
          <circle
            className="progress-ring"
            cx="82"
            cy="82"
            r="71"
            stroke={fill}
            strokeWidth="13"
            strokeLinecap="round"
            transform="rotate(-90 82 82)"
            pathLength="100"
            strokeDasharray={`${score} 100`}
          />
        )}
      </svg>
      <div className="dial-label">
        <strong>{score ?? '—'}</strong>
        <span>/ 100</span>
      </div>
    </div>
  )
}

function Summary({ report, onFilter, onInfo }) {
  return (
    <section className="panel summary" aria-label="Tổng quan điểm SEO">
      <div className="score-left">
        <Dial score={report.score} />
        <div className="legend">
          <button className="legend-title" onClick={onInfo} aria-label="Cách tính điểm SEO">
            Điểm SEO <Info size={15} />
          </button>
          {['pass', 'warn', 'fail', 'unknown'].map((key) => (
            <button className="legend-row" key={key} onClick={() => onFilter(key)}>
              <i className={'dot ' + key} />
              {statusInfo[key][0]}
              <b>{report.checks.filter((c) => c.status === key).length}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="bar-list">
        {report.pillars.map(({ score, weight }, n) => {
          const [name, Icon] = pillars[n]
          return (
            <button
              className="bar-item"
              onClick={() => onFilter('all', n)}
              key={n}
              title={`Xem ${name} · Trọng số ${weight}%`}
            >
              <span className="bar-caption">
                <Icon size={16} strokeWidth={1.8} />
                {name}
                <span className="bar-num">
                  {score == null ? (
                    'Chưa đo'
                  ) : (
                    <>
                      <b>{score}</b>
                      <span>/100</span>
                    </>
                  )}
                </span>
              </span>
              <span className="bar-track">
                <span
                  style={{
                    width: `${score || 0}%`,
                    background: `var(--bar-${score < 50 ? 'bad' : score < 80 ? 'warn' : 'good'})`,
                  }}
                />
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Check({ check }) {
  const { pillar, title, evidence, fix, method, status } = check
  const [label, Icon] = statusInfo[status]
  return (
    <details className="check">
      <summary>
        <span className={'status-icon ' + status}>
          <Icon size={18} strokeWidth={2} />
        </span>
        <div className="check-name">
          <b>{title}</b>
          <span>{pillars[pillar][0]}</span>
        </div>
        <span className={'tag ' + status}>{label}</span>
        <ChevronDown className="more-arrow" size={17} />
      </summary>
      <div className="check-body">
        <span className="method">{methods[method]}</span>
        <p>{evidence}</p>
        {fix && (
          <p className="fix">
            <b>Cách xử lý: </b>
            {fix}
          </p>
        )}
      </div>
    </details>
  )
}

export function Dashboard({ report, showKeywords, pickKeyword, open }) {
  const [filter, setFilter] = useState('issues')
  const [pillar, setPillar] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const list = useRef(null)
  const ordered = report.checks
    .filter(
      (c) =>
        (pillar == null || c.pillar === pillar) &&
        (filter === 'issues' ? ['fail', 'warn'].includes(c.status) : filter === 'all' || c.status === filter),
    )
    .sort((a, b) => statusInfo[a.status][2] - statusInfo[b.status][2])
  const filterBy = (value, n = null) => {
    setFilter(value)
    setPillar(n)
    setExpanded(false)
    requestAnimationFrame(() => list.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const title =
    pillar !== null
      ? pillars[pillar][0]
      : filter === 'issues'
        ? 'Vấn đề cần cải thiện'
        : filter === 'all'
          ? 'Tất cả tiêu chí'
          : { pass: 'Tiêu chí đạt', warn: 'Cảnh báo', fail: 'Lỗi cần sửa', unknown: 'Tiêu chí chưa đo' }[
              filter
            ]
  return (
    <>
      {report.gates.map((g) => (
        <div className="notice blocking" key={g}>
          <TriangleAlert size={18} />
          {g}
        </div>
      ))}
      <Summary report={report} onFilter={filterBy} onInfo={() => open('scoring')} />
      <div className="output-grid">
        <section className="panel issues" ref={list}>
          <div className="panel-top row spread">
            <div className="row heading-group">
              <ListChecks size={21} />
              <h3>{title}</h3>
              <span className="count">{ordered.length}</span>
            </div>
            {pillar !== null ? (
              <button className="icon-btn" onClick={() => filterBy('issues')} aria-label="Bỏ lọc nhóm">
                <X size={17} />
              </button>
            ) : (
              <label className="select-wrap">
                <Filter size={14} />
                <select
                  aria-label="Lọc tiêu chí SEO"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value)
                    setExpanded(false)
                  }}
                >
                  <option value="issues">Mọi mức độ</option>
                  <option value="fail">Lỗi</option>
                  <option value="warn">Cảnh báo</option>
                  <option value="pass">Đạt</option>
                  <option value="unknown">Chưa đo</option>
                  <option value="all">Tất cả</option>
                </select>
                <ChevronDown size={14} />
              </label>
            )}
          </div>
          <div key={`${filter}-${pillar}`}>
            {ordered.slice(0, expanded ? undefined : 5).map((c) => (
              <Check key={c.id} check={c} />
            ))}
            {!ordered.length && (
              <p className="empty row">
                <CircleCheck size={19} />
                Không có tiêu chí thuộc nhóm này.
              </p>
            )}
          </div>
          {(ordered.length > 5 || filter !== 'all' || pillar !== null) && (
            <div className="panel-bottom row spread">
              {ordered.length > 5 && (
                <button className="text-btn" onClick={() => setExpanded(!expanded)}>
                  {expanded ? 'Thu gọn' : `Xem thêm ${ordered.length - 5} mục`}
                  <ChevronDown size={15} style={{ transform: expanded ? 'rotate(180deg)' : '' }} />
                </button>
              )}
              {(filter !== 'all' || pillar !== null) && (
                <button className="text-btn" onClick={() => filterBy('all')}>
                  Tất cả tiêu chí <ArrowRight size={15} />
                </button>
              )}
            </div>
          )}
        </section>
        <aside className="panel keyword-preview">
          <div className="panel-top row spread">
            <div className="row heading-group">
              <Sparkles size={20} />
              <h3>Gợi ý từ khóa</h3>
            </div>
            <button className="text-btn" onClick={showKeywords}>
              Xem tất cả <ArrowRight size={15} />
            </button>
          </div>
          {report.groups.slice(0, 5).map((group, i) => (
            <button className="keyword-preview-row" key={group.primary} onClick={() => pickKeyword(i)}>
              <span className="kw-rank">{String(i + 1).padStart(2, '0')}</span>
              <b>{group.primary}</b>
              <span className={'priority ' + group.priority}>
                {group.priority === 'P0' ? 'Cao' : group.priority === 'P1' ? 'Vừa' : 'Thấp'}
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          <div className="keyword-note">
            {report.groups.length
              ? 'Mức ưu tiên dựa trên nội dung, không phải lượng tìm kiếm tại Mỹ.'
              : 'Chưa đủ nội dung để gợi ý từ khóa. Bạn có thể nhập truy vấn từ CSV.'}
          </div>
          <div className="panel-bottom">
            <button className="text-btn" onClick={() => open('import')}>
              Đối chiếu dữ liệu từ khóa US <ArrowUpRight size={15} />
            </button>
          </div>
        </aside>
      </div>
      <footer className="report-foot row spread">
        <span>
          {report.checks.filter((c) => c.status !== 'unknown').length}/{report.checks.length} tiêu chí có dữ
          liệu · {sourceLabels[report.source]} · {dateTime(report.time)}
        </span>
        <button className="text-btn" onClick={() => open('technical')}>
          <FileCode2 size={16} /> Chi tiết kỹ thuật
        </button>
      </footer>
    </>
  )
}
