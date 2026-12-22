import { handleNetlify } from '../../server/netlifyHandler.js'

// Native Functions v2 routing. Do not import the Express listener or Vite here.
export default function ranklens(request, context) {
  return handleNetlify(request, context)
}

export const config = {
  path: ['/api/health', '/api/audit', '/api/site-scan', '/api/search-analytics'],
  method: ['GET', 'POST'],
  rateLimit: { windowLimit: 100, windowSize: 60, aggregateBy: ['ip'], action: 'rate_limit' },
}
