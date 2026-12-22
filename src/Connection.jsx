import { useEffect, useState } from 'react'
import { apiFetch, hasAccess, setAccess } from './api.js'

export function Connection({ close }) {
  const [status, setStatus] = useState(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(hasAccess)
  const file = location.protocol === 'file:'
  useEffect(() => {
    if (file) return
    const controller = new AbortController()
    apiFetch('/api/health', { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        if (data.app === 'RankLens') setStatus(data)
        else setError(data.error || 'Không nhận diện được API RankLens.')
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Không thể kết nối tới máy chủ RankLens.')
      })
    return () => controller.abort()
  }, [file])
  if (file)
    return <p>Đang mở tệp ngoại tuyến. Dùng bản Netlify hoặc máy chủ Node để tra cứu URL trực tiếp.</p>
  if (error)
    return (
      <p className="form-error" role="alert">
        {error}
      </p>
    )
  if (!status) return <p role="status">Đang kiểm tra kết nối…</p>
  return (
    <div className="prose">
      <div className="note">
        <b>Đã kết nối · {status.runtime === 'netlify' ? 'Netlify Functions' : 'Node.js'}</b>
        {status.runtime === 'netlify' && (
          <p>Quét HTML gốc, không chạy Chromium. Sitemap được chia thành các lô ngắn.</p>
        )}
      </div>
      {status.private ? (
        <form
          className="prose"
          onSubmit={(e) => {
            e.preventDefault()
            setAccess(password)
            setPassword('')
            close()
          }}
        >
          <p>
            API riêng tư. Nhập mật khẩu đã cấu hình trên Netlify rồi thực hiện lại thao tác. Chỉ giữ trong thẻ
            hiện tại, không lưu vào báo cáo.
          </p>
          <label>
            Mật khẩu RankLens
            <input
              className="input"
              autoComplete="off"
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <div className="row">
            <button type="submit" className="btn primary">
              Dùng cho thẻ này
            </button>
            {saved && (
              <button
                className="btn"
                type="button"
                onClick={() => {
                  setAccess('')
                  setSaved(false)
                }}
              >
                Quên mật khẩu
              </button>
            )}
          </div>
        </form>
      ) : status.runtime === 'netlify' ? (
        <p>
          Quét trang công khai không cần khóa API. Để chỉ mình bạn sử dụng API, đặt biến RANKLENS_PASSWORD
          trong Netlify và triển khai lại. Search Console riêng tư không được bật khi chưa có mật khẩu.
        </p>
      ) : (
        <p>Quét URL và sitemap trực tiếp từ máy chủ. Không cần khóa dịch vụ tra cứu.</p>
      )}
    </div>
  )
}
