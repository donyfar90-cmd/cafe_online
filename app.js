const $ = id => document.getElementById(id);
const rupiah = n => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function saveJson(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

const FALLBACK_MENUS = [
  { id: 'cf-1', name: 'Es Kopi Susu Gula Aren', price: 18000, category: 'Kopi', badge: 'Best Seller', icon: '🧋', desc: 'Espresso house blend, fresh milk & gula aren organik.', available: true },
  { id: 'cf-2', name: 'Caffe Latte (Hot / Ice)', price: 22000, category: 'Kopi', badge: 'Favorit', icon: '☕', desc: 'Double shot espresso dengan steamed milk lembut.', available: true },
  { id: 'cf-3', name: 'Matcha Latte Creamy', price: 23000, category: 'Non-Kopi', badge: 'Signature', icon: '🍵', desc: 'Pure Uji Matcha Jepang dengan susu creamy.', available: true },
  { id: 'cf-4', name: 'Nasi Goreng Spesial Kafe', price: 28000, category: 'Makanan', badge: 'Mengenyangkan', icon: '🍛', desc: 'Nasi goreng rempah dengan telur mata sapi & ayam suwir.', available: true },
  { id: 'cf-5', name: 'Croissant Butter Warm', price: 19000, category: 'Snack', badge: 'Fresh Oven', icon: '🥐', desc: 'Croissant renyah berlapis mentega hangat.', available: true }
];

let shopBrand = loadJson('cust_cafe_brand', {
  name: 'Kafe Nusantara',
  tagline: 'Fresh Brew & Cozy Space',
  address: 'Jl. Kopi Nikmat No. 12',
  logo: '',
  emoji: '☕'
});

let menus = loadJson('cust_cafe_menus', FALLBACK_MENUS);
let myOrders = loadJson('cust_cafe_orders', []);
let cart = [];
let activeCategory = 'Semua';

function notify(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(notify._t);
  notify._t = setTimeout(() => { el.style.display = 'none'; }, 3200);
}

// Detect Table Number from URL (?meja=Meja%2003 or /meja/3)
function detectTableFromUrl() {
  const params = new URLSearchParams(window.location.search);
  let meja = params.get('meja') || params.get('table');
  if (!meja) {
    const m = window.location.pathname.match(/\/meja\/([A-Za-z0-9_-]+)/i);
    if (m && m[1]) {
      meja = 'Meja ' + m[1].padStart(2, '0');
    }
  }
  if (meja) {
    $('tableInput').value = meja;
    $('tableBadge').textContent = '🪑 ' + meja;
    $('summaryTableText').textContent = meja;
  }
}

$('tableInput').addEventListener('input', () => {
  const val = $('tableInput').value.trim() || 'Meja 01';
  $('tableBadge').textContent = '🪑 ' + val;
  $('summaryTableText').textContent = val;
});

function renderCafeBranding() {
  const logoHtml = shopBrand.logo
    ? `<img src="${shopBrand.logo}" alt="Logo">`
    : esc(shopBrand.emoji || '☕');
  $('custLogoBox').innerHTML = logoHtml;
  $('headerShopTitle').textContent = shopBrand.name || 'Kafe Nusantara';
  $('headerShopAddress').textContent = shopBrand.address || shopBrand.tagline || 'Self-Order Menu Kafe';
  document.title = `${shopBrand.name || 'Menu Kafe'} — Scan & Pesan`;
}

// Load latest Cafe Branding & Menu directly from Local Cafe Server (/api/menu)
async function fetchCafeMenuFromLocalServer() {
  try {
    const res = await fetch('/api/menu', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && data.shop) {
        shopBrand = { ...shopBrand, ...data.shop };
        saveJson('cust_cafe_brand', shopBrand);
        renderCafeBranding();
      }
      if (Array.isArray(data && data.menus) && data.menus.length > 0) {
        menus = data.menus;
        saveJson('cust_cafe_menus', menus);
        renderMenus();
      }
      $('syncStatusText').textContent = '🟢 Terhubung ke Aplikasi Kasir Kafe. Pesanan langsung masuk ke dapur & kasir.';
      return;
    }
  } catch (e) {}
  $('syncStatusText').textContent = 'Menu siap dipesan. Pastikan terhubung ke Wi-Fi Kafe.';
}

function renderMenus() {
  const q = ($('searchMenu').value || '').trim().toLowerCase();
  const list = menus.filter(m => {
    if (m.available === false) return false;
    const matchCat = activeCategory === 'Semua' || m.category === activeCategory;
    const matchQ = !q || m.name.toLowerCase().includes(q) || (m.desc || '').toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  if (!list.length) {
    $('menuGrid').innerHTML = '<div class="exclusive-card"><p class="dish-desc">Menu tidak ditemukan untuk kategori ini.</p></div>';
    return;
  }

  $('menuGrid').innerHTML = list.map(m => `
    <article class="exclusive-card">
      <div>
        <div class="card-top">
          <div class="dish-icon">${esc(m.icon || '☕')}</div>
          <span class="badge">${esc(m.badge || m.category || 'Menu')}</span>
        </div>
        <h3 class="dish-title">${esc(m.name)}</h3>
        <p class="dish-desc">${esc(m.desc || '')}</p>
      </div>
      <div class="card-bottom">
        <span class="price-tag">${rupiah(m.price)}</span>
        <button class="add-btn" type="button" data-id="${esc(m.id)}">+ Pilih</button>
      </div>
    </article>
  `).join('');

  document.querySelectorAll('.add-btn').forEach(btn => {
    btn.onclick = () => {
      const item = menus.find(x => x.id === btn.dataset.id);
      if (!item) return;
      const ex = cart.find(x => x.id === item.id);
      if (ex) ex.qty++;
      else cart.push({ id: item.id, name: item.name, price: item.price, qty: 1, note: '' });
      renderCart();
      notify(`${item.name} masuk keranjang meja`);
    };
  });
}

function renderCart() {
  const box = $('cartList');
  if (!cart.length) {
    box.innerHTML = '<p class="muted">Keranjang meja masih kosong. Silakan pilih menu kopi atau makanan di atas.</p>';
    $('totalQtyText').textContent = '0 item';
    $('subtotalText').textContent = rupiah(0);
    return;
  }

  box.innerHTML = cart.map(i => `
    <div class="cart-item">
      <div class="cart-item-top">
        <div>
          <strong>${esc(i.name)}</strong>
          <div class="muted">${rupiah(i.price)} × ${i.qty} = <b>${rupiah(i.price * i.qty)}</b></div>
        </div>
        <div class="qty-group">
          <button class="qty-btn dec" type="button" data-id="${esc(i.id)}">−</button>
          <b>${i.qty}</b>
          <button class="qty-btn inc" type="button" data-id="${esc(i.id)}">+</button>
        </div>
      </div>
      <input class="item-note-input" type="text" data-id="${esc(i.id)}" value="${esc(i.note || '')}" placeholder="Catatan item (contoh: Less sugar / Extra ice)...">
    </div>
  `).join('');

  box.querySelectorAll('.dec').forEach(b => b.onclick = () => {
    const x = cart.find(i => i.id === b.dataset.id);
    if (!x) return;
    if (x.qty > 1) x.qty--;
    else cart = cart.filter(i => i.id !== x.id);
    renderCart();
  });
  box.querySelectorAll('.inc').forEach(b => b.onclick = () => {
    const x = cart.find(i => i.id === b.dataset.id);
    if (x) x.qty++;
    renderCart();
  });
  box.querySelectorAll('.item-note-input').forEach(inp => inp.addEventListener('input', () => {
    const x = cart.find(i => i.id === inp.dataset.id);
    if (x) x.note = inp.value;
  }));

  const qty = cart.reduce((s, i) => s + i.qty, 0);
  const sub = cart.reduce((s, i) => s + i.price * i.qty, 0);
  $('totalQtyText').textContent = `${qty} item`;
  $('subtotalText').textContent = rupiah(sub);
}

$('clearCartBtn').onclick = () => {
  cart = [];
  renderCart();
  notify('Keranjang dikosongkan');
};

$('submitTableOrderBtn').onclick = async () => {
  if (!cart.length) return notify('Pilih menu terlebih dahulu sebelum memesan.');
  const table = $('tableInput').value.trim() || 'Meja 01';
  const customerName = $('custName').value.trim() || 'Tamu ' + table;
  const payMethod = $('payMethodInput').value;
  const note = $('custNote').value.trim();

  const nowId = Date.now().toString();
  const orderPayload = {
    id: nowId,
    code: 'CF-' + nowId.slice(-5),
    table,
    customerName,
    payMethod,
    note,
    items: cart.map(i => ({ name: i.name, price: i.price, qty: i.qty, note: i.note || '' })),
    total: cart.reduce((s, i) => s + i.price * i.qty, 0),
    status: 'Baru Masuk',
    paid: false,
    createdAt: new Date().toISOString()
  };

  const btn = $('submitTableOrderBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Mengirim Pesanan ke Kasir...';

  try {
    const res = await fetch('/api/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderPayload)
    });
    if (!res.ok) throw new Error('Server error');

    myOrders.unshift(orderPayload);
    saveJson('cust_cafe_orders', myOrders);
    cart = [];
    $('custNote').value = '';
    renderCart();
    updateHistoryBadge();
    renderHistory();
    $('historySection').classList.remove('hidden');
    $('historySection').scrollIntoView({ behavior: 'smooth' });
    notify('✅ Pesanan berhasil dikirim! Mohon tunggu, pesanan & nota segera diantar ke meja Anda.');
  } catch (e) {
    notify('⚠️ Gagal terhubung ke kasir. Pastikan HP terhubung ke Wi-Fi Kafe.');
  } finally {
    btn.disabled = false;
    btn.textContent = '🛎️ Kirim Pesanan ke Kasir Sekarang';
  }
};

function updateHistoryBadge() {
  $('historyCount').textContent = String(myOrders.length);
}

async function syncOrderStatusesFromServer() {
  if (!myOrders.length) return;
  try {
    const res = await fetch('/api/orders', { cache: 'no-store' });
    if (res.ok) {
      const serverOrders = await res.json();
      if (Array.isArray(serverOrders)) {
        myOrders = myOrders.map(local => {
          const found = serverOrders.find(s => s.id === local.id);
          return found ? { ...local, status: found.status, paid: found.paid } : local;
        });
        saveJson('cust_cafe_orders', myOrders);
        renderHistory();
      }
    }
  } catch (e) {}
}

function renderHistory() {
  const box = $('historyList');
  if (!myOrders.length) {
    box.innerHTML = '<p class="muted">Belum ada pesanan dari perangkat ini.</p>';
    return;
  }
  box.innerHTML = myOrders.map(o => `
    <div class="history-item">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <strong>🪑 ${esc(o.table)} • #${esc(o.code)} (${esc(o.customerName)})</strong>
        <span class="status-pill">${esc(o.status || 'Baru Masuk')} ${o.paid ? '• ✅ Lunas' : ''}</span>
      </div>
      <div class="muted">${new Date(o.createdAt).toLocaleString('id-ID')}</div>
      <div style="margin:6px 0;font-size:14px;">
        ${(o.items || []).map(i => `• ${esc(i.name)} (${i.qty}x)${i.note ? ` [${esc(i.note)}]` : ''}`).join('<br>')}
      </div>
      <div><strong>Total: ${rupiah(o.total)}</strong></div>
    </div>
  `).join('');
}

document.querySelectorAll('.cat-btn').forEach(btn => btn.onclick = () => {
  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  activeCategory = btn.dataset.cat;
  renderMenus();
});

$('searchMenu').addEventListener('input', renderMenus);
$('openHistoryBtn').onclick = () => {
  syncOrderStatusesFromServer();
  $('historySection').classList.toggle('hidden');
  if (!$('historySection').classList.contains('hidden')) {
    $('historySection').scrollIntoView({ behavior: 'smooth' });
  }
};
$('refreshStatusBtn').onclick = () => {
  syncOrderStatusesFromServer();
  notify('Status pesanan diperbarui');
};
$('closeHistoryBtn').onclick = () => $('historySection').classList.add('hidden');

detectTableFromUrl();
renderCafeBranding();
renderMenus();
renderCart();
updateHistoryBadge();
renderHistory();
fetchCafeMenuFromLocalServer();
setInterval(syncOrderStatusesFromServer, 5000);
