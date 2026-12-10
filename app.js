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

const DEFAULT_CAFE_MENUS = [
  { id: 'cf-1', name: 'Es Kopi Susu Gula Aren', price: 18000, category: 'Kopi', badge: 'Best Seller', icon: '🧋', desc: 'Espresso house blend, fresh milk & gula aren organik.', available: true },
  { id: 'cf-2', name: 'Caffe Latte (Hot / Ice)', price: 22000, category: 'Kopi', badge: 'Favorit', icon: '☕', desc: 'Double shot espresso dengan steamed milk lembut.', available: true },
  { id: 'cf-3', name: 'Americano Arabica', price: 16000, category: 'Kopi', badge: 'Classic', icon: '🖤', desc: '100% biji kopi Arabica pilihan, segar & bold.', available: true },
  { id: 'cf-4', name: 'Matcha Latte Creamy', price: 23000, category: 'Non-Kopi', badge: 'Signature', icon: '🍵', desc: 'Pure Uji Matcha Jepang dengan susu creamy.', available: true },
  { id: 'cf-5', name: 'Chocolate Hazelnut', price: 21000, category: 'Non-Kopi', badge: 'Manis', icon: '🍫', desc: 'Cokelat premium Belgia berpadu aroma hazelnut.', available: true },
  { id: 'cf-6', name: 'Nasi Goreng Spesial Kafe', price: 28000, category: 'Makanan', badge: 'Mengenyangkan', icon: '🍛', desc: 'Nasi goreng rempah dengan telur mata sapi & ayam suwir.', available: true },
  { id: 'cf-7', name: 'Croissant Butter Warm', price: 19000, category: 'Snack', badge: 'Fresh Oven', icon: '🥐', desc: 'Croissant renyah berlapis mentega hangat.', available: true },
  { id: 'cf-8', name: 'French Fries & Aioli', price: 17000, category: 'Snack', badge: 'Sharing', icon: '🍟', desc: 'Kentang goreng renyah dengan saus garlic aioli.', available: true }
];

let cafeBrand = loadJson('cafe_brand', {
  name: 'Kafe Nusantara',
  tagline: 'Fresh Brew & Cozy Space',
  address: 'Jl. Kopi Nikmat No. 12 • Telp 0812-3456-7890',
  footer: 'Terima kasih! Wi-Fi Kafe: kafenusantara123',
  logo: '',
  emoji: '☕'
});

let netConfig = loadJson('cafe_net', {
  localIp: '192.168.1.10',
  tableCount: 8
});

let menus = loadJson('cafe_menus', DEFAULT_CAFE_MENUS);
if (!Array.isArray(menus) || !menus.length) {
  menus = DEFAULT_CAFE_MENUS;
  saveJson('cafe_menus', menus);
}

let orders = loadJson('cafe_orders', []);
let posCart = [];
let posCategory = 'Semua';
let activeReceiptOrder = null;

function notify(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(notify._t);
  notify._t = setTimeout(() => { el.style.display = 'none'; }, 3000);
}

// Alamat loopback hanya untuk komunikasi Owner WebView dengan server di tablet yang sama.
const LOCAL_SERVER = 'http://127.0.0.1:8080';

async function localRequest(path, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${LOCAL_SERVER}${path}`, {
      ...options, cache: 'no-store', signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${path}`);
    return response;
  } finally {
    clearTimeout(timer);
  }
}

// Push state; retry karena WebView kadang tampil sebelum NanoHTTPD siap.
async function syncStateToLocalServer() {
  saveJson('cafe_brand', cafeBrand);
  saveJson('cafe_menus', menus);
  const payload = JSON.stringify({ shop: cafeBrand, menus });
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await localRequest('/api/sync-state', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload
      });
      $('serverBadge').textContent = '🟢 Server lokal aktif • menu tersinkron';
      return true;
    } catch (e) {
      lastError = e;
      await new Promise(resolve => setTimeout(resolve, 700 * (attempt + 1)));
    }
  }
  $('serverBadge').textContent = '🔴 Server lokal belum tersambung';
  console.warn('Sinkron menu gagal:', lastError);
  return false;
}

async function refreshLocalNetworkIp() {
  try {
    const response = await localRequest('/api/network');
    const data = await response.json();
    if (data.ip && data.ip !== '127.0.0.1') {
      const input = $('localIpInput');
      const current = (input.value || '').trim();
      // Isi otomatis hanya jika kosong atau masih memakai IP contoh bawaan.
      if (!current || current === '192.168.1.10' || current === '127.0.0.1') {
        netConfig.localIp = data.ip;
        input.value = data.ip;
        saveJson('cafe_net', netConfig);
      }
      renderQrCards();
      return data.ip;
    }
  } catch (e) { console.warn('Deteksi IP server gagal:', e); }
  return null;
}

// Pull incoming table orders from embedded NanoHTTPD local server
async function pullOrdersFromLocalServer(silent = false) {
  try {
    const res = await localRequest('/api/orders');
    if (res.ok) {
      const serverOrders = await res.json();
      if (Array.isArray(serverOrders)) {
        const map = new Map();
        orders.forEach(o => map.set(o.id, o));
        let addedCount = 0;
        serverOrders.forEach(so => {
          if (!map.has(so.id)) {
            addedCount++;
            map.set(so.id, so);
          } else {
            const local = map.get(so.id);
            map.set(so.id, { ...local, ...so }); // Server tablet is authoritative for status and payment.
          }
        });
        orders = Array.from(map.values()).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        saveJson('cafe_orders', orders);
        renderOrders();
        if (addedCount > 0) notify(`🔔 ${addedCount} pesanan meja baru masuk!`);
        else if (!silent) notify('Daftar pesanan meja sudah terbaru');
      }
      $('serverBadge').textContent = '🟢 Owner + Kasir + Web Lokal :8080';
      return;
    }
  } catch (e) {
    $('serverBadge').textContent = '🟡 Mode Browser Lokal';
  }
  if (!silent) notify('Memuat pesanan dari penyimpanan lokal');
}

async function updateOrderOnServer(order) {
  saveJson('cafe_orders', orders);
  try {
    await localRequest('/api/order-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: order.id, status: order.status, paid: !!order.paid })
    });
  } catch (e) {}
}

function renderBrandUI() {
  const logoHtml = cafeBrand.logo
    ? `<img src="${cafeBrand.logo}" alt="Logo Kafe">`
    : esc(cafeBrand.emoji || '☕');

  $('ownerLogoBox').innerHTML = logoHtml;
  $('ownerCafeTitle').textContent = cafeBrand.name || 'Kafe Nusantara';
  $('ownerCafeTagline').textContent = cafeBrand.tagline || 'Sistem Kasir Kafe & QR Meja';

  $('brandLogoPreview').innerHTML = logoHtml;
  $('brandNamePreview').textContent = cafeBrand.name || 'Kafe Nusantara';
  $('brandTaglinePreview').textContent = `${cafeBrand.tagline || ''} • ${cafeBrand.address || ''}`;

  $('cafeNameInput').value = cafeBrand.name || '';
  $('cafeTaglineInput').value = cafeBrand.tagline || '';
  $('cafeAddressInput').value = cafeBrand.address || '';
  $('cafeFooterInput').value = cafeBrand.footer || '';
  $('cafeEmojiInput').value = cafeBrand.emoji || '☕';
}

function renderStats() {
  const today = new Date().toISOString().slice(0, 10);
  const todayOrders = orders.filter(o => (o.createdAt || '').slice(0, 10) === today);
  const activeCount = orders.filter(o => o.status !== 'Selesai').length;
  $('statPending').textContent = String(activeCount);
  $('statSales').textContent = rupiah(todayOrders.reduce((s, o) => s + (Number(o.total) || 0), 0));
  $('orderBadge').textContent = String(activeCount);
}

function renderOrders() {
  renderStats();
  const box = $('ordersList');
  if (!orders.length) {
    box.innerHTML = '<p class="muted">Belum ada pesanan masuk. Pelanggan tinggal scan QR Meja untuk memesan.</p>';
    return;
  }

  box.innerHTML = orders.map(o => {
    const isNew = o.status === 'Baru Masuk';
    return `
      <div class="order-card-item ${isNew ? 'new-order' : ''}">
        <div class="order-top">
          <div>
            <span class="table-badge">🪑 ${esc(o.table || 'Meja')}</span>
            <strong style="margin-left:6px;">#${esc(o.code || o.id.slice(-5))} • ${esc(o.customerName || 'Tamu')}</strong>
          </div>
          <div>
            <span class="status-pill ${o.paid ? 'paid' : ''}">${o.paid ? '✅ Lunas' : '⏳ Belum Bayar'}</span>
            <span class="status-pill">${esc(o.status || 'Baru Masuk')}</span>
          </div>
        </div>
        <div class="muted" style="margin-top:4px;">${new Date(o.createdAt || Date.now()).toLocaleString('id-ID')} • Metode: <b>${esc(o.payMethod || 'Bayar di Kasir / Meja')}</b></div>
        <div style="margin:8px 0;font-size:14px;">
          ${(o.items || []).map(i => `• <b>${esc(i.name)}</b> (${i.qty}x)${i.note ? ` <i>[${esc(i.note)}]</i>` : ''}`).join('<br>')}
        </div>
        ${o.note ? `<div class="muted">Catatan Meja: <b>${esc(o.note)}</b></div>` : ''}
        <div style="margin:6px 0;font-size:15px;"><strong>Total: ${rupiah(o.total)}</strong></div>
        <div class="btn-row" style="margin-top:8px;">
          <button class="primary deliver-receipt-btn" type="button" data-id="${esc(o.id)}">🍽️ Antar & Serahkan Nota</button>
          <button class="outline mark-paid-btn" type="button" data-id="${esc(o.id)}">${o.paid ? '✅ Sudah Lunas' : '💵 Tandai Lunas'}</button>
          <button class="outline finish-btn" type="button" data-id="${esc(o.id)}">✔️ Selesai</button>
          <button class="danger del-order-btn" type="button" data-id="${esc(o.id)}">Hapus</button>
        </div>
      </div>
    `;
  }).join('');

  box.querySelectorAll('.deliver-receipt-btn').forEach(btn => {
    btn.onclick = async () => {
      const ord = orders.find(x => x.id === btn.dataset.id);
      if (!ord) return;
      ord.status = 'Sedang Diantar';
      await updateOrderOnServer(ord);
      renderOrders();
      openReceiptModal(ord);
    };
  });

  box.querySelectorAll('.mark-paid-btn').forEach(btn => {
    btn.onclick = async () => {
      const ord = orders.find(x => x.id === btn.dataset.id);
      if (!ord) return;
      ord.paid = !ord.paid;
      await updateOrderOnServer(ord);
      renderOrders();
      notify(ord.paid ? `Pesanan #${ord.code} ditandai LUNAS` : 'Status bayar diubah');
    };
  });

  box.querySelectorAll('.finish-btn').forEach(btn => {
    btn.onclick = async () => {
      const ord = orders.find(x => x.id === btn.dataset.id);
      if (!ord) return;
      ord.status = 'Selesai';
      ord.paid = true;
      await updateOrderOnServer(ord);
      renderOrders();
      notify(`Pesanan ${ord.table} selesai`);
    };
  });

  box.querySelectorAll('.del-order-btn').forEach(btn => {
    btn.onclick = () => {
      orders = orders.filter(x => x.id !== btn.dataset.id);
      saveJson('cafe_orders', orders);
      renderOrders();
    };
  });
}

// Receipt Modal
function formatCafeReceipt(order) {
  const lines = [
    `================================`,
    `   ${(cafeBrand.name || 'KAFE NUSANTARA').toUpperCase()}`,
    cafeBrand.tagline ? `   ${cafeBrand.tagline}` : null,
    cafeBrand.address ? `   ${cafeBrand.address}` : null,
    `================================`,
    `No. Nota  : #${order.code || order.id.slice(-5)}`,
    `Meja      : ${order.table || 'Meja'}`,
    `Pelanggan : ${order.customerName || 'Tamu'}`,
    `Waktu     : ${new Date(order.createdAt).toLocaleString('id-ID')}`,
    `Status    : ${order.paid ? 'LUNAS' : 'TAGIHAN MEJA'} (${order.payMethod || 'Tunai'})`,
    `--------------------------------`,
    ...(order.items || []).map(i => `${i.name}${i.note ? ` (${i.note})` : ''}
  ${i.qty} x ${rupiah(i.price)} = ${rupiah(i.price * i.qty)}`),
    `--------------------------------`,
    `TOTAL     : ${rupiah(order.total)}`,
    order.cashPaid ? `Bayar     : ${rupiah(order.cashPaid)}` : null,
    order.change > 0 ? `Kembali   : ${rupiah(order.change)}` : null,
    `================================`,
    `  ${cafeBrand.footer || 'Terima kasih atas kunjungan Anda!'}`,
    `================================`
  ].filter(Boolean);
  return lines.join('\n');
}

function openReceiptModal(order) {
  activeReceiptOrder = order;
  $('receiptVisualHeader').innerHTML = cafeBrand.logo
    ? `<img src="${cafeBrand.logo}" alt="Logo"><br><strong>${esc(cafeBrand.name)}</strong>`
    : `<strong>${esc(cafeBrand.emoji || '☕')} ${esc(cafeBrand.name)}</strong>`;
  $('receiptPrintArea').textContent = formatCafeReceipt(order);
  $('receiptModal').classList.remove('hidden');
}

$('closeReceiptBtn').onclick = () => $('receiptModal').classList.add('hidden');
$('printReceiptBtn').onclick = () => window.print();
$('waReceiptBtn').onclick = () => {
  if (!activeReceiptOrder) return;
  const text = encodeURIComponent(formatCafeReceipt(activeReceiptOrder));
  window.open(`https://wa.me/?text=${text}`, '_blank');
};

// Direct POS Cashier
function renderPosMenu() {
  const q = ($('posSearch').value || '').trim().toLowerCase();
  const list = menus.filter(m => {
    if (m.available === false) return false;
    const matchCat = posCategory === 'Semua' || m.category === posCategory;
    const matchQ = !q || m.name.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  $('posMenuGrid').innerHTML = list.map(m => `
    <div class="pos-item">
      <div>
        <div style="font-size:20px;">${esc(m.icon || '☕')}</div>
        <strong style="font-size:13.5px;">${esc(m.name)}</strong>
        <div class="muted" style="font-size:11.5px;">${esc(m.category)}</div>
      </div>
      <div>
        <div style="font-weight:800;color:var(--coffee);margin-bottom:5px;">${rupiah(m.price)}</div>
        <button class="primary add-pos-btn" style="width:100%;padding:6px;" type="button" data-id="${esc(m.id)}">+ Tambah</button>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.add-pos-btn').forEach(btn => {
    btn.onclick = () => {
      const m = menus.find(x => x.id === btn.dataset.id);
      if (!m) return;
      const ex = posCart.find(x => x.id === m.id);
      if (ex) ex.qty++;
      else posCart.push({ id: m.id, name: m.name, price: m.price, qty: 1 });
      renderPosCart();
    };
  });
}

function renderPosCart() {
  const box = $('posCartList');
  if (!posCart.length) {
    box.innerHTML = '<p class="muted">Pilih menu di samping untuk kasir langsung.</p>';
    $('posTotalText').textContent = rupiah(0);
    $('posChangeText').textContent = rupiah(0);
    return;
  }
  box.innerHTML = posCart.map(i => `
    <div class="cart-line">
      <div class="grow">
        <b>${esc(i.name)}</b><br>
        <small class="muted">${rupiah(i.price)} × ${i.qty}</small>
      </div>
      <button class="qty-btn dec-pos" type="button" data-id="${esc(i.id)}">−</button>
      <b>${i.qty}</b>
      <button class="qty-btn inc-pos" type="button" data-id="${esc(i.id)}">+</button>
    </div>
  `).join('');

  box.querySelectorAll('.dec-pos').forEach(b => b.onclick = () => {
    const x = posCart.find(i => i.id === b.dataset.id);
    if (x.qty > 1) x.qty--;
    else posCart = posCart.filter(i => i.id !== x.id);
    renderPosCart();
  });
  box.querySelectorAll('.inc-pos').forEach(b => b.onclick = () => {
    const x = posCart.find(i => i.id === b.dataset.id);
    if (x) x.qty++;
    renderPosCart();
  });

  const total = posCart.reduce((s, i) => s + i.price * i.qty, 0);
  $('posTotalText').textContent = rupiah(total);
  const paid = Number($('posCashPaid').value) || 0;
  const change = Math.max(0, paid - total);
  $('posChangeText').textContent = rupiah(change);
}

$('posSearch').addEventListener('input', renderPosMenu);
$('posCashPaid').addEventListener('input', renderPosCart);
document.querySelectorAll('#posCategories .cat-pill').forEach(b => b.onclick = () => {
  document.querySelectorAll('#posCategories .cat-pill').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  posCategory = b.dataset.cat;
  renderPosMenu();
});
$('clearPosCartBtn').onclick = () => { posCart = []; renderPosCart(); };

$('submitPosOrderBtn').onclick = async () => {
  if (!posCart.length) return notify('Keranjang kasir masih kosong');
  const total = posCart.reduce((s, i) => s + i.price * i.qty, 0);
  const payMethod = $('posPayMethod').value;
  const cashPaid = payMethod === 'Tunai' ? (Number($('posCashPaid').value) || total) : total;
  const nowId = Date.now().toString();
  const order = {
    id: nowId,
    code: 'CF-' + nowId.slice(-5),
    table: $('posTableInput').value.trim() || 'Kasir',
    customerName: $('posCustInput').value.trim() || 'Tamu Kafe',
    payMethod,
    items: posCart.map(i => ({ ...i })),
    total,
    cashPaid,
    change: Math.max(0, cashPaid - total),
    status: 'Sedang Diantar',
    paid: true,
    createdAt: new Date().toISOString()
  };
  orders.unshift(order);
  await updateOrderOnServer(order);
  posCart = [];
  $('posCashPaid').value = '';
  renderPosCart();
  renderOrders();
  openReceiptModal(order);
};

// QR Table Generator
function renderQrCards() {
  $('localIpInput').value = netConfig.localIp || ''; 
  $('tableCountInput').value = netConfig.tableCount || 8;
  const ip = (netConfig.localIp || '').trim() || '127.0.0.1';
  const count = Math.max(1, Math.min(50, Number(netConfig.tableCount) || 8));
  const cards = [];
  for (let i = 1; i <= count; i++) {
    const mejaLabel = `Meja ${String(i).padStart(2, '0')}`;
    const url = `http://${ip}:8080/meja/${i}?meja=${encodeURIComponent(mejaLabel)}`;
    const qrImg = `${LOCAL_SERVER}/api/qr?text=${encodeURIComponent(url)}`;
    cards.push(`
      <div class="qr-card">
        <div style="font-weight:800;color:var(--coffee);margin-bottom:6px;">🪑 ${mejaLabel}</div>
        <img src="${qrImg}" alt="QR ${mejaLabel}" loading="lazy">
        <div class="qr-url">${esc(url)}</div>
        <button class="outline copy-qr-url" style="width:100%;padding:6px;font-size:12px;" type="button" data-url="${esc(url)}">📋 Salin Link Meja</button>
      </div>
    `);
  }
  $('qrGrid').innerHTML = cards.join('');
  document.querySelectorAll('.copy-qr-url').forEach(btn => {
    btn.onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(btn.dataset.url);
      notify('Link web lokal meja disalin!');
    };
  });
}

$('saveNetworkBtn').onclick = () => {
  netConfig.localIp = $('localIpInput').value.trim();
  if (!netConfig.localIp) return notify('Isi IP Wi-Fi tablet Owner terlebih dahulu.');
  netConfig.tableCount = Math.max(1, Number($('tableCountInput').value) || 8);
  saveJson('cafe_net', netConfig);
  renderQrCards();
  notify('QR Meja Web Lokal diperbarui');
};

$('openLocalPreviewBtn').onclick = () => {
  const ip = ($('localIpInput').value || netConfig.localIp || '').trim();
  if (!ip) return notify('IP Wi-Fi tablet belum terdeteksi. Pastikan server aktif.');
  window.open(`http://${ip}:8080/meja/1?meja=Meja%2001`, '_blank');
};

// Manage Cafe Menus
function renderOwnerMenus() {
  $('ownerMenuList').innerHTML = menus.map(m => `
    <div class="admin-row">
      <div class="grow">
        <strong>${esc(m.icon || '☕')} ${esc(m.name)}</strong>
        <div class="muted">${rupiah(m.price)} • ${esc(m.category)} • <b>${m.available === false ? 'Habis' : 'Tersedia'}</b></div>
      </div>
      <div class="btn-row" style="margin-top:0;">
        <button class="outline edit-menu" type="button" data-id="${esc(m.id)}">Edit</button>
        <button class="outline toggle-menu" type="button" data-id="${esc(m.id)}">${m.available === false ? 'Set Ready' : 'Set Habis'}</button>
        <button class="danger del-menu" type="button" data-id="${esc(m.id)}">Hapus</button>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.edit-menu').forEach(btn => btn.onclick = () => {
    const m = menus.find(x => x.id === btn.dataset.id);
    if (!m) return;
    $('editMenuId').value = m.id;
    $('menuName').value = m.name;
    $('menuPrice').value = m.price;
    $('menuCategory').value = m.category || 'Kopi';
    $('menuBadge').value = m.badge || 'Signature';
    $('menuIcon').value = m.icon || '☕';
    $('menuAvailable').value = m.available === false ? 'false' : 'true';
    $('menuDesc').value = m.desc || '';
    $('cancelEditBtn').classList.remove('hidden');
    $('saveMenuBtn').textContent = 'Update Menu Kafe';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.querySelectorAll('.toggle-menu').forEach(btn => btn.onclick = async () => {
    const m = menus.find(x => x.id === btn.dataset.id);
    if (!m) return;
    m.available = m.available === false;
    await syncStateToLocalServer();
    renderOwnerMenus();
    renderPosMenu();
    notify('Status menu disinkronkan ke Web Lokal');
  });

  document.querySelectorAll('.del-menu').forEach(btn => btn.onclick = async () => {
    menus = menus.filter(x => x.id !== btn.dataset.id);
    await syncStateToLocalServer();
    renderOwnerMenus();
    renderPosMenu();
    notify('Menu dihapus');
  });
}

$('saveMenuBtn').onclick = async () => {
  const name = $('menuName').value.trim();
  const price = Number($('menuPrice').value);
  if (!name || price <= 0) return notify('Isi nama menu dan harga yang valid');
  const itemData = {
    name,
    price,
    category: $('menuCategory').value,
    badge: $('menuBadge').value.trim() || 'Signature',
    icon: $('menuIcon').value.trim() || '☕',
    available: $('menuAvailable').value === 'true',
    desc: $('menuDesc').value.trim()
  };
  const editId = $('editMenuId').value;
  if (editId) {
    const target = menus.find(x => x.id === editId);
    if (target) Object.assign(target, itemData);
  } else {
    menus.unshift({ id: 'cf-' + Date.now(), ...itemData });
  }
  $('editMenuId').value = '';
  $('menuName').value = '';
  $('menuPrice').value = '';
  $('menuDesc').value = '';
  $('cancelEditBtn').classList.add('hidden');
  $('saveMenuBtn').textContent = '💾 Simpan & Sinkron ke Web Lokal';
  await syncStateToLocalServer();
  renderOwnerMenus();
  renderPosMenu();
  notify('Menu kafe disimpan & langsung tayang di Web Lokal!');
};

$('cancelEditBtn').onclick = () => {
  $('editMenuId').value = '';
  $('menuName').value = '';
  $('menuPrice').value = '';
  $('menuDesc').value = '';
  $('cancelEditBtn').classList.add('hidden');
  $('saveMenuBtn').textContent = '💾 Simpan & Sinkron ke Web Lokal';
};

// Logo Upload & Cafe Branding Settings
$('cafeLogoFileInput').addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      cafeBrand.logo = canvas.toDataURL('image/png', 0.9);
      renderBrandUI();
      notify('Logo kafe berhasil dimuat (klik Simpan untuk menerapkan)');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

$('resetLogoBtn').onclick = async () => {
  cafeBrand.logo = '';
  $('cafeLogoFileInput').value = '';
  renderBrandUI();
  await syncStateToLocalServer();
  notify('Gambar logo dihapus, kembali ke ikon');
};

$('saveBrandBtn').onclick = async () => {
  cafeBrand.name = $('cafeNameInput').value.trim() || 'Kafe Nusantara';
  cafeBrand.tagline = $('cafeTaglineInput').value.trim() || 'Fresh Brew & Cozy Space';
  cafeBrand.address = $('cafeAddressInput').value.trim();
  cafeBrand.footer = $('cafeFooterInput').value.trim() || 'Terima kasih atas kunjungan Anda!';
  cafeBrand.emoji = $('cafeEmojiInput').value.trim() || '☕';
  renderBrandUI();
  await syncStateToLocalServer();
  notify('Logo & Nama Kafe disimpan dan disinkronkan ke Web Pelanggan!');
};

$('clearOrdersBtn').onclick = () => {
  if (confirm('Hapus semua riwayat pesanan di layar ini?')) {
    orders = [];
    saveJson('cafe_orders', orders);
    renderOrders();
    notify('Riwayat pesanan dibersihkan');
  }
};

// Tabs
document.querySelectorAll('#ownerTabs .tab').forEach(tab => {
  tab.onclick = () => {
    document.querySelectorAll('#ownerTabs .tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    $(tab.dataset.tab).classList.add('active');
  };
});

$('pullOrdersBtn').onclick = () => pullOrdersFromLocalServer(false);

// Init & Auto-Polling
renderBrandUI();
renderOwnerMenus();
renderPosMenu();
renderPosCart();
renderQrCards();
renderOrders();
refreshLocalNetworkIp().then(() => syncStateToLocalServer());
pullOrdersFromLocalServer(true);
setTimeout(() => { syncStateToLocalServer(); pullOrdersFromLocalServer(true); }, 1800);

setInterval(() => {
  if ($('autoRefreshCheck').checked) {
    pullOrdersFromLocalServer(true);
  }
}, 4000);
