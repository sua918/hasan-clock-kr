// Vercel 함수 진입점. vercel.json이 모든 경로를 여기로 보내며, 원래 경로는 __path 쿼리로도 함께 넘긴다.
import { requestListener } from '../server.mjs';

export default function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.searchParams.has('__path')) {
    const original = url.searchParams.get('__path');
    url.searchParams.delete('__path');
    const query = url.searchParams.toString();
    req.url = `/${original.replace(/^\/+/, '')}${query ? `?${query}` : ''}`;
  }
  return requestListener(req, res);
}
