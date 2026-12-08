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

/** 靜態資源服務對 HEAD 不回內容也不帶 Content-Length，所以一律用 GET 取檔，HEAD 只回標頭。 */
export async function serveMedia(request, assets) {
  const head = request.method === 'HEAD';
  const res = await assets.fetch(head ? new Request(request, { method: 'GET' }) : request);
  if (res.status !== 200) return res;
  const body = await res.arrayBuffer();
  const size = body.byteLength;
  const headers = new Headers(res.headers);
  headers.set('Accept-Ranges', 'bytes');
  const range = parseRange(request.headers.get('Range'), size);
  if (range === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${size}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  const { start, end } = range || { start: 0, end: size - 1 };
  headers.set('Content-Length', String(end - start + 1));
  if (range) headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  const payload = head ? null : (range ? body.slice(start, end + 1) : body);
  return new Response(payload, { status: range ? 206 : 200, headers });
}
