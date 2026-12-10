// Kafe Nusantara Order: Cloudflare Worker
// Menggantikan server tablet: menyajikan web pelanggan + API pesanan/menu.
// Binding: KV "CAFE" (data), ASSETS (folder www_customer), secret ADMIN_TOKEN (opsional tapi disarankan).

const ORDER_TTL = 60 * 60 * 24 * 30; // pesanan disimpan 30 hari
const MAX_BODY = 2_000_000;          // 2 MB (logo/QRIS bisa berupa data URL)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Admin-Token',
  'Access-Control-Max-Age': '86400',
};
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
  });

// Aksi Owner/Kasir wajib token bila ADMIN_TOKEN diset
function isAdmin(req, env) {
  if (!env.ADMIN_TOKEN) return true;
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') || req.headers.get('X-Admin-Token') || '';
  return t.length === env.ADMIN_TOKEN.length && t === env.ADMIN_TOKEN;
}

async function body(req) {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Error('Body terlalu besar');
  return text ? JSON.parse(text) : {};
}

const str = (v, n = 200) => String(v ?? '').slice(0, n);
const num = v => (Number.isFinite(+v) && +v >= 0 ? Math.round(+v) : 0);

// Rapikan pesanan dari pelanggan (jangan percaya input mentah)
function normalizeOrder(o) {
  const items = (Array.isArray(o.items) ? o.items : []).slice(0, 60).map(i => ({
    name: str(i.name, 120), price: num(i.price), qty: Math.max(1, num(i.qty)), note: str(i.note, 200),
  }));
  const id = str(o.id, 40).replace(/[^\w-]/g, '') || 'ORD-' + Date.now();
  return {
    id,
    code: str(o.code, 20) || 'CF-' + id.slice(-5),
    table: str(o.table, 40) || 'Meja 01',
    customerName: str(o.customerName || o.customer, 80) || 'Tamu',
    customer: str(o.customerName || o.customer, 80) || 'Tamu',
    payMethod: str(o.payMethod, 40),
    note: str(o.note, 300),
    items,
    total: num(o.total) || items.reduce((s, i) => s + i.price * i.qty, 0),
    status: 'Baru Masuk',
    paid: false,
    createdAt: o.createdAt || new Date().toISOString(),
  };
}

async function readState(env) {
  return (await env.CAFE.get('state', 'json')) || {};
}

async function listOrders(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.CAFE.list({ prefix: 'order:', cursor });
    const rows = await Promise.all(page.keys.map(k => env.CAFE.get(k.name, 'json')));
    out.push(...rows.filter(Boolean));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function api(req, env, url) {
  const path = url.pathname, m = req.method;

  if (m === 'GET' && (path === '/api/ping' || path === '/api/heartbeat')) return json({ ok: true, time: Date.now() });

  // Menu + identitas kafe (publik)
  if (m === 'GET' && path === '/api/menu') {
    const s = await readState(env);
    const shop = { name: 'Kafe Nusantara', ...(s.brand || s.shop || {}) };
    if (!shop.tagline) shop.tagline = shop.sub || '';
    if (!shop.logo) shop.logo = shop.logoData || '';
    const menus = (s.menuList || s.menus || []).map(x => ({ ...x, category: x.category || x.cat || 'Menu', badge: x.badge || x.tag || '' }));
    return json({ shop, menus });
  }

  // Pelanggan hanya boleh melihat status pesanannya sendiri: /api/orders?ids=a,b
  if (m === 'GET' && path === '/api/orders') {
    if (isAdmin(req, env) && (req.headers.get('Authorization') || req.headers.get('X-Admin-Token'))) return json(await listOrders(env));
    const ids = (url.searchParams.get('ids') || '').split(',').map(x => x.trim().replace(/[^\w-]/g, '')).filter(Boolean).slice(0, 30);
    const rows = await Promise.all(ids.map(id => env.CAFE.get('order:' + id, 'json')));
    return json(rows.filter(Boolean).map(({ id, status, paid, code }) => ({ id, status, paid, code })));
  }

  if (m === 'GET' && path === '/api/status') {
    if (!isAdmin(req, env)) return json({ ok: false, error: 'Unauthorized' }, 401);
    return json({ status: 'online', orders: await listOrders(env) });
  }

  // Pelanggan kirim pesanan (publik)
  if (m === 'POST' && (path === '/api/order' || path === '/api/orders')) {
    const o = normalizeOrder(await body(req));
    if (!o.items.length) return json({ ok: false, error: 'Pesanan kosong' }, 400);
    const key = 'order:' + o.id;
    if (!(await env.CAFE.get(key))) await env.CAFE.put(key, JSON.stringify(o), { expirationTtl: ORDER_TTL });
    return json({ ok: true, orderId: o.id });
  }

  // === Khusus Owner/Kasir ===
  if (m === 'POST' && path === '/api/order-status') {
    if (!isAdmin(req, env)) return json({ ok: false, error: 'Unauthorized' }, 401);
    const r = await body(req), key = 'order:' + str(r.id, 40).replace(/[^\w-]/g, '');
    const o = await env.CAFE.get(key, 'json');
    if (!o) return json({ ok: false, error: 'Pesanan tidak ditemukan' }, 404);
    if ('status' in r) o.status = str(r.status, 40);
    if ('paid' in r) o.paid = !!r.paid;
    await env.CAFE.put(key, JSON.stringify(o), { expirationTtl: ORDER_TTL });
    return json({ ok: true });
  }

  if (m === 'POST' && (path === '/api/sync' || path === '/api/sync-state')) {
    if (!isAdmin(req, env)) return json({ ok: false, error: 'Unauthorized' }, 401);
    const b = await body(req), s = await readState(env);
    if (b.brand || b.shop) s.brand = b.brand || b.shop;
    if (b.menuList || b.menus) s.menuList = b.menuList || b.menus;
    await env.CAFE.put('state', JSON.stringify(s));
    if (Array.isArray(b.orders)) { // gabungkan status terbaru dari aplikasi Owner
      for (const raw of b.orders.slice(0, 500)) {
        const id = str(raw.id, 40).replace(/[^\w-]/g, ''); if (!id) continue;
        const cur = await env.CAFE.get('order:' + id, 'json');
        const next = cur ? { ...cur, status: raw.status ?? cur.status, paid: raw.paid ?? cur.paid } : normalizeOrder(raw);
        if (!cur) { next.status = str(raw.status, 40) || next.status; next.paid = !!raw.paid; }
        await env.CAFE.put('order:' + id, JSON.stringify(next), { expirationTtl: ORDER_TTL });
      }
    }
    return json({ ok: true });
  }

  // Gambar QR: dialihkan ke layanan QR publik. Untuk QRIS toko, isi shop.qris dengan gambar QRIS statis.
  if (m === 'GET' && path === '/api/qr') {
    const text = url.searchParams.get('text');
    if (!text) return new Response('Parameter text wajib diisi', { status: 400, headers: CORS });
    return Response.redirect('https://api.qrserver.com/v1/create-qr-code/?size=400x400&margin=8&data=' + encodeURIComponent(text.slice(0, 500)), 302);
  }

  return json({ ok: false, error: 'Not found' }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(req, env, url);
      } catch (e) {
        return json({ ok: false, error: e.message || 'Server error' }, e instanceof SyntaxError ? 400 : 500);
      }
    }
    // QR meja: /meja/20 atau /customer.html -> halaman pelanggan
    if (url.pathname.startsWith('/meja') || url.pathname === '/customer.html') {
      const u = new URL('/', url); u.search = url.search;
      return env.ASSETS.fetch(new Request(u, req));
    }
    return env.ASSETS.fetch(req);
  },
};
