/**
 * 影片檔的 Range 請求：靜態資源服務對 Range 一律回 200 整檔，iOS Safari 的 <video> 需要 206 才會播放。
 * 依 RFC 9110 只處理單一區段（bytes=a-b、a-、-n），其他格式照原樣回整檔。
 */
const SINGLE_RANGE = /^bytes=(\d*)-(\d*)$/;

export function parseRange(header, size) {
  const m = SINGLE_RANGE.exec((header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    return suffix === 0 ? 'unsatisfiable' : { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(m[1]);
  const end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  return start >= size || start > end ? 'unsatisfiable' : { start, end };
}

export async function serveMedia(request, assets) {
  const res = await assets.fetch(request);
  if (res.status !== 200) return res;
  const headers = new Headers(res.headers);
  headers.set('Accept-Ranges', 'bytes');
  const header = request.headers.get('Range');
  if (!header) return new Response(res.body, { status: 200, headers });
  const body = await res.arrayBuffer();
  const range = parseRange(header, body.byteLength);
  if (range === null) return new Response(body, { status: 200, headers });
  if (range === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${body.byteLength}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${body.byteLength}`);
  headers.set('Content-Length', String(range.end - range.start + 1));
  return new Response(body.slice(range.start, range.end + 1), { status: 206, headers });
}
