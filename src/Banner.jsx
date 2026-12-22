import { memo, useRef } from 'react'
import { Link2, X, Search, LoaderCircle } from 'lucide-react'

// Two families of elevation contours cross over the horizon of the banner.
const Contours = memo(function Contours() {
  return (
    <svg
      aria-hidden="true"
      className="landscape"
      viewBox="0 0 1160 220"
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        <linearGradient id="elevation">
          <stop stopColor="#56efb3" stopOpacity="0" />
          <stop offset=".44" stopColor="#46e3b5" stopOpacity=".42" />
          <stop offset=".8" stopColor="#6bffc4" stopOpacity=".84" />
          <stop offset="1" stopColor="#c9ff90" stopOpacity=".45" />
        </linearGradient>
        <linearGradient id="ridge">
          <stop stopColor="#3fdfba" stopOpacity="0" />
          <stop offset=".55" stopColor="#39d6bd" stopOpacity=".38" />
          <stop offset="1" stopColor="#52e8c3" stopOpacity=".62" />
        </linearGradient>
      </defs>
      <g stroke="url(#ridge)" strokeWidth=".9">
        {Array.from({ length: 36 }, (_, i) => (
          <path
            key={i}
            d={`M340 ${121 + i * 4} C 523 ${119 + i * 5} ${652 + i * 2} ${-54 + i * 5} ${810 + i * 1.6} ${67 + i * 3.1} S 1048 ${170 - i * 4} 1210 ${-44 + i * 1.6}`}
          />
        ))}
      </g>
      <g stroke="url(#elevation)" strokeWidth=".95">
        {Array.from({ length: 45 }, (_, i) => (
          <path
            key={i}
            d={`M405 ${110 + i * 3} C 639 ${-56 + i * 5.8} ${718 - i * 1.5} ${245 - i * 4.2} ${914 - i} ${60 + i * 2.5} S ${1109 + i * 1.2} ${119 + i * 2.8} 1240 ${55 + i * 3}`}
            opacity={1 - i * 0.012}
          />
        ))}
      </g>
    </svg>
  )
})

export function Flag() {
  return (
    <svg
      width="23"
      height="16"
      viewBox="0 0 23 16"
      aria-label="Hoa Kỳ"
      role="img"
      style={{ borderRadius: 3 }}
    >
      <path fill="#fff" d="M0 0h23v16H0z" />
      {Array.from({ length: 7 }, (_, i) => (
        <rect key={i} y={(i * 32) / 13} width="23" height={16 / 13} fill="#dc4350" />
      ))}
      <path fill="#324b92" d="M0 0h10.3v8.62H0z" />
      {Array.from({ length: 20 }, (_, i) => (
        <circle key={i} cx={1.15 + 2 * (i % 5)} cy={1.18 + 2 * Math.floor(i / 5)} r=".51" fill="white" />
      ))}
    </svg>
  )
}

export function Banner({ url, onChange, onSubmit, loading }) {
  const field = useRef(null)
  return (
    <section className="banner" aria-label="Phân tích URL">
      <Contours />
      <h1>Kiểm tra SEO website</h1>
      <p>
        {location.protocol === 'file:'
          ? 'Bản ngoại tuyến · Điền URL dự kiến và nhập HTML để phân tích nội dung.'
          : 'Phân tích từng URL và khám phá cơ hội từ khóa tại thị trường Mỹ.'}
      </p>
      <form
        className="url-form"
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
      >
        <div className="url-entry row">
          <Link2 className="link-icon" size={21} strokeWidth={2} />
          <input
            id="page-url"
            ref={field}
            type="text"
            inputMode="url"
            aria-label="URL cần kiểm tra"
            placeholder="Dán URL trang cần kiểm tra…"
            autoComplete="off"
            spellCheck="false"
            value={url}
            readOnly={loading}
            onChange={(e) => onChange(e.target.value)}
            onFocus={(e) => e.target.select()}
          />
          {url && !loading && (
            <button
              type="button"
              className="icon-btn erase"
              aria-label="Xóa URL"
              onClick={() => {
                onChange('')
                field.current.focus()
              }}
            >
              <X size={17} />
            </button>
          )}
          <div className="country row" title="Thị trường mục tiêu: Hoa Kỳ, tiếng Anh">
            <Flag />
            <span>Hoa Kỳ</span>
          </div>
        </div>
        <button type="submit" disabled={loading} className="submit-url">
          {loading ? (
            <>
              <LoaderCircle className="spin" size={20} />
              Đang quét
            </>
          ) : (
            <>
              <Search size={20} strokeWidth={2.25} />
              Phân tích
            </>
          )}
        </button>
      </form>
    </section>
  )
}
