import { describe, expect, it } from 'vitest';
import { parseRange, serveMedia } from '../src/media.js';
import worker from '../src/worker.js';

const BYTES = Uint8Array.from({ length: 100 }, (_, i) => i);
const assets = {
  fetch: async (request) => (new URL(request.url).pathname === '/media/clip.mp4'
    ? new Response(request.method === 'HEAD' ? null : BYTES, { headers: { 'Content-Type': 'video/mp4' } })
    : new Response('index', { status: 200, headers: { 'Content-Type': 'text/html' } })),
};
const get = (path, range, method = 'GET') =>
  new Request(`https://chess.test${path}`, { method, headers: range ? { Range: range } : {} });

describe('parseRange', () => {
  it.each([
    ['bytes=0-9', { start: 0, end: 9 }],
    ['bytes=90-', { start: 90, end: 99 }],
    ['bytes=-10', { start: 90, end: 99 }],
    ['bytes=95-500', { start: 95, end: 99 }],
    ['bytes=-500', { start: 0, end: 99 }],
  ])('%s', (header, expected) => expect(parseRange(header, 100)).toEqual(expected));

  it.each(['bytes=100-', 'bytes=10-5', 'bytes=-0'])('%s 超出範圍', (header) =>
    expect(parseRange(header, 100)).toBe('unsatisfiable'));

  it.each([undefined, 'bytes=-', 'bytes=0-1,5-6', 'items=0-1'])('%s 不處理', (header) =>
    expect(parseRange(header, 100)).toBeNull());
});

describe('serveMedia', () => {
  it('有 Range 回 206 與對應位元組', async () => {
    const res = await serveMedia(get('/media/clip.mp4', 'bytes=10-19'), assets);
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe('bytes 10-19/100');
    expect(res.headers.get('Content-Length')).toBe('10');
    expect(res.headers.get('Content-Type')).toBe('video/mp4');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([...BYTES.slice(10, 20)]);
  });

  it('沒有 Range 回整檔並宣告 Accept-Ranges', async () => {
    const res = await serveMedia(get('/media/clip.mp4'), assets);
    expect(res.status).toBe(200);
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
    expect((await res.arrayBuffer()).byteLength).toBe(100);
  });

  it('超出範圍回 416', async () => {
    const res = await serveMedia(get('/media/clip.mp4', 'bytes=200-'), assets);
    expect(res.status).toBe(416);
    expect(res.headers.get('Content-Range')).toBe('bytes */100');
  });

  it('HEAD 回整檔大小、不帶內容', async () => {
    const res = await serveMedia(get('/media/clip.mp4', undefined, 'HEAD'), assets);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Length')).toBe('100');
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
    expect(res.body).toBeNull();
  });

  it('HEAD 帶 Range 回 206 標頭、不帶內容', async () => {
    const res = await serveMedia(get('/media/clip.mp4', 'bytes=0-9', 'HEAD'), assets);
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe('bytes 0-9/100');
    expect(res.headers.get('Content-Length')).toBe('10');
    expect(res.body).toBeNull();
  });

  it('Worker 把 /media/ 交給 serveMedia', async () => {
    const res = await worker.fetch(get('/media/clip.mp4', 'bytes=0-0'), { ASSETS: assets });
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe('bytes 0-0/100');
  });
});
