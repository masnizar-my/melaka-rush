// DOM HUD: stats bar, phone with orders, toasts, minimap, big map, summary, garage, auth, leaderboard.
import { CFG, BIKES, UPGRADES, PLATES, DEFAULT_PLATE, RIDER_TITLES, sanitizePlate, customPlatePrice, getBikeSpecs, getRiderStats } from './config.js';
import { rm } from './economy.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function tierBadge(id) {
  const t = RIDER_TITLES.find((x) => x.id === id) || RIDER_TITLES[0];
  return `<span class="tierBadge" style="color:${t.color};background:${t.bg}">${t.id}</span>`;
}

export class UI {
  constructor(game) {
    this.g = game;
    this.mini = $('mini').getContext('2d');
    this._phoneT = 0;
    $('phoneToggle').onclick = () => { $('phone').classList.toggle('min'); $('phoneToggle').textContent = $('phone').classList.contains('min') ? '+' : '–'; };
    $('phoneBody').addEventListener('click', (e) => this._phoneClick(e));
    $('mini').addEventListener('click', () => this.g.openMap());
    $('garageCard').addEventListener('click', (e) => this.g.onGarageClick(e));
    $('garageCard').addEventListener('input', (e) => this.g.onGarageInput && this.g.onGarageInput(e));
  }

  toast(msg, kind = 'info') {
    const el = document.createElement('div');
    el.className = 'toast ' + kind; el.textContent = msg;
    const box = $('toasts'); box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.remove(), 3800);
  }

  hud(sh, bike, dt) {
    const h = sh.clockHour, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    $('vClock').textContent = `${hh}:${String(mm).padStart(2, '0')}`;
    const L = Math.ceil(sh.timeLeft);
    $('vLeft').textContent = `${Math.floor(L / 60)}:${String(L % 60).padStart(2, '0')} left`;
    $('sClock').style.color = sh.timeLeft < 30 ? '#ff8a80' : '';
    $('vCash').textContent = rm(sh.cash); $('vCash').style.color = sh.cash < 10 ? '#ffab91' : '';
    $('vApp').textContent = rm(sh.app);
    $('vFuelL').textContent = sh.fuel.toFixed(1) + 'L';
    const f = Math.min(1, sh.fuel / sh.tank);
    $('mFuel').style.width = (f * 100) + '%'; $('mFuel').style.background = f < 0.15 ? '#ff5252' : f < 0.3 ? '#ffb300' : '';
    $('sFuel').classList.toggle('fuelnav', !!sh.fuelNav);
    $('btnFuelNav').classList.toggle('fuelnav', !!sh.fuelNav);
    $('mHp').style.width = sh.hp + '%'; $('mHp').style.background = sh.hp < 35 ? '#ff5252' : sh.hp < 65 ? '#ffb300' : '#4fc3f7';
    $('vRate').textContent = sh.ratingAvg.toFixed(1) + '★';
    $('surge').classList.toggle('hidden', !sh.surge);
    $('vSpeed').textContent = Math.round(Math.abs(bike.speed) * 3.6);
    const wb = $('btnWheelie'), wv = $('vWheelie');
    if (bike.wheelieLeft > 0) {
      wb.classList.add('active'); wb.classList.remove('cd');
      wv.textContent = bike.wheelieLeft.toFixed(1) + 's!';
    } else if (bike.wheelieCd > 0) {
      wb.classList.remove('active'); wb.classList.add('cd');
      wv.textContent = Math.ceil(bike.wheelieCd) + 's';
    } else {
      wb.classList.remove('active', 'cd');
      wv.textContent = 'wheelie';
    }
    $('btnHorn').classList.toggle('active', !!bike.honking);
    this._phoneT -= dt;
    if (this._phoneT <= 0) { this._phoneT = 0.25; this.phone(sh); }
  }

  phone(sh) {
    const rows = [];
    if (sh.fuelNav) {
      const d = Math.hypot(sh.fuelNav.x - this.g.bike.x, sh.fuelNav.z - this.g.bike.z);
      rows.push(`<div class="ord nav" style="border-left-color:#ff5252">
        <div class="fee" style="color:#ff8a80">⛽ GPS</div>
        <div class="t">⛽ ${sh.fuelNav.name}</div>
        <div class="m">${Math.round(d)}m away · RON95 ${rm(CFG.FUEL_PRICE)}/L</div>
        <div class="btnrow"><button data-stopfuel="1">✖ Cancel fuel GPS</button></div>
      </div>`);
    }
    for (const o of sh.active) {
      const left = Math.max(0, o.deadline - sh.time);
      const late = sh.time > o.deadline;
      const where = o.state === 'toPickup' ? `🟢 Pick up: ${o.eat.n}` : `🟠 Deliver: ${o.customer} · ${o.dropName}`;
      rows.push(`<div class="ord ${!sh.fuelNav && sh.nav === o ? 'nav' : ''}" data-nav="${o.id}" style="border-left-color:${o.state === 'toPickup' ? '#00e676' : '#ff9100'}">
        <div class="fee">${rm(o.fee)}</div>
        <div class="t">${where}</div>
        <div class="m">${o.qty}× ${o.food} ${o.cash ? `<span class="tag cash">CASH ${rm(o.cost)}</span>` : '<span class="tag app">CASHLESS</span>'}${o.fragile ? '<span class="tag frag">SPILLS</span>' : ''}</div>
        <div class="m">${late ? '<b style="color:#ff8a80">LATE!</b>' : `⏱ ${Math.ceil(left)}s`} · ${Math.round(o.dist || 0)}m ${o.state === 'toDrop' ? `· <span class="cond">food ${Math.round(o.cond)}%</span>` : ''}</div>
      </div>`);
    }
    if (!sh.offers.length && sh.active.length < CFG.MAX_CARRY) rows.push('<div class="empty">Waiting for orders… ride around 🛵</div>');
    for (const o of sh.offers) {
      const why = sh.canAccept(o);
      const ttl = Math.max(0, (o.expires - sh.time) / CFG.OFFER_TTL);
      const d = Math.hypot(o.eat.x - this.g.bike.x, o.eat.z - this.g.bike.z);
      rows.push(`<div class="ord offer">
        <div class="fee">${rm(o.fee)}</div>
        <div class="t">🍽️ ${o.eat.n}</div>
        <div class="m">${o.qty}× ${o.food}</div>
        <div class="m">${o.cash ? `<span class="tag cash">CASH · pay ${rm(o.cost)}</span>` : '<span class="tag app">CASHLESS</span>'}${o.fragile ? '<span class="tag frag">SPILLS</span>' : ''}${sh.surge ? '<span class="tag surge">SURGE</span>' : ''}</div>
        <div class="m">${Math.round(d)}m away · trip ${o.km.toFixed(1)}km</div>
        <div class="btnrow"><button class="acc ${why ? 'no' : ''}" data-acc="${o.id}">${why ? '✋ ' + (o.cash && sh.cash < o.cost ? 'No cash' : 'Box full') : '✔ Accept'}</button><button data-dec="${o.id}">✖</button></div>
        <div class="exp" style="width:${ttl * 100}%"></div>
      </div>`);
    }
    const html = rows.join('');
    if (html !== this._lastPhone) { $('phoneBody').innerHTML = html; this._lastPhone = html; }
  }

  _phoneClick(e) {
    const sh = this.g.shift; if (!sh) return;
    const t = e.target.closest('[data-acc],[data-dec],[data-nav],[data-stopfuel]'); if (!t) return;
    if (t.dataset.stopfuel) {
      sh.fuelNav = null; this.g.onNav();
    } else if (t.dataset.acc) {
      const o = sh.offers.find(x => x.id == t.dataset.acc); if (!o) return;
      const why = sh.accept(o);
      if (why) { this.toast('✋ ' + why, 'warn'); this.g.sfx.bad(); }
      else { this.toast(`📍 Head to ${o.eat.n}`, 'info'); this.g.sfx.pickup(); }
    } else if (t.dataset.dec) {
      const o = sh.offers.find(x => x.id == t.dataset.dec); if (o) sh.decline(o);
    } else if (t.dataset.nav) {
      const o = sh.active.find(x => x.id == t.dataset.nav); if (o) { sh.fuelNav = null; sh.nav = o; this.g.onNav(); }
    }
    this._lastPhone = ''; this.phone(sh);
  }

  action(html) {
    const el = $('action');
    if (!html) { if (!el.classList.contains('hidden')) { el.classList.add('hidden'); this._act = ''; } return; }
    el.classList.remove('hidden');
    if (this._act !== html) { el.innerHTML = html; this._act = html; }
  }

  pickupBar(frac) {
    const el = $('pickupBar');
    if (frac <= 0) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden'); el.firstElementChild.style.width = Math.min(100, frac * 100) + '%';
  }

  street(name) { const el = $('street'); el.textContent = name || '—'; }

  // ---------- maps ----------
  _markers(sh) {
    const out = [];
    for (const s of this.g.world.stations) {
      const sel = sh && sh.fuelNav && sh.fuelNav.x === s.x && sh.fuelNav.z === s.z;
      out.push({ x: s.x, z: s.z, c: '#e53935', r: sel ? 7 : 4, label: '⛽' });
    }
    if (sh) {
      for (const o of sh.offers) out.push({ x: o.eat.x, z: o.eat.z, c: '#ffffff', r: 4 });
      for (const o of sh.active) {
        const t = sh.targetOf(o);
        out.push({ x: t.x, z: t.z, c: o.state === 'toPickup' ? '#00e676' : '#ff9100', r: 6 });
      }
    }
    return out;
  }

  minimap(bike, route) {
    const ctx = this.mini, W = 300, R = 150;
    const mm = this.g.world.minimap;
    const zoom = 1.0 / 0.3 * 0.9; // ~0.9 px per metre on 300px canvas => 166m radius
    const s = mm.scale;
    const sh = this.g.shift;
    const nt = sh && sh.navTarget();
    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath(); ctx.arc(R, R, R, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#c9cfa4'; ctx.fillRect(0, 0, W, W);
    ctx.translate(R, R);
    ctx.rotate(Math.PI + bike.heading);
    ctx.scale(zoom, zoom);
    ctx.translate(-(bike.x - mm.x0) * s, -(bike.z - mm.z0) * s);
    ctx.drawImage(mm.canvas, 0, 0);
    const P = (x, z) => [(x - mm.x0) * s, (z - mm.z0) * s];
    if (route && route.length > 1) {
      ctx.strokeStyle = nt && nt.isFuel ? '#ff3d3d' : '#00c853'; ctx.lineWidth = 6 / zoom * 1.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); route.forEach(([x, z], i) => { const [X, Y] = P(x, z); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
    }
    for (const m of this._markers(sh)) {
      const [X, Y] = P(m.x, m.z);
      ctx.fillStyle = m.c; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 / zoom;
      ctx.beginPath(); ctx.arc(X, Y, m.r * 2 / zoom, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    // edge indicator for nav target
    if (nt) {
      const dx = nt.x - bike.x, dz = nt.z - bike.z;
      const dist = Math.hypot(dx, dz);
      const px = dist * zoom * s;
      if (px > R - 12) {
        const a = Math.atan2(dz, dx) + Math.PI + bike.heading;
        const ex = R + Math.cos(a) * (R - 14), ey = R + Math.sin(a) * (R - 14);
        ctx.fillStyle = nt.css;
        ctx.beginPath(); ctx.arc(ex, ey, 11, 0, Math.PI * 2); ctx.fill();
      }
    }
    // player arrow
    ctx.fillStyle = '#00b14f'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(R, R - 14); ctx.lineTo(R + 10, R + 10); ctx.lineTo(R, R + 5); ctx.lineTo(R - 10, R + 10); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  bigmap(bike, route) {
    const cv = $('bigmap'), mm = this.g.world.minimap;
    const W = Math.min(innerWidth, innerHeight * mm.canvas.width / mm.canvas.height);
    cv.width = mm.canvas.width; cv.height = mm.canvas.height;
    cv.style.width = W + 'px';
    const ctx = cv.getContext('2d'), s = mm.scale;
    const sh = this.g.shift;
    ctx.drawImage(mm.canvas, 0, 0);
    const P = (x, z) => [(x - mm.x0) * s, (z - mm.z0) * s];
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    for (const sg of this.g.world.sights) { const [X, Y] = P(sg.x, sg.z); ctx.fillStyle = '#7a1010'; ctx.fillText(sg.label, X, Y - 6); ctx.fillRect(X - 2, Y - 2, 4, 4); }
    if (route && route.length > 1) {
      ctx.strokeStyle = sh && sh.fuelNav ? '#ff3d3d' : '#00c853'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
      ctx.beginPath(); route.forEach(([x, z], i) => { const [X, Y] = P(x, z); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
    }
    for (const m of this._markers(sh)) {
      const [X, Y] = P(m.x, m.z);
      ctx.fillStyle = m.c; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X, Y, m.r * 1.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    const [X, Y] = P(bike.x, bike.z);
    ctx.fillStyle = '#00b14f'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(X, Y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  summary(r, gameOver) {
    const row = (k, v, cls = '') => `<tr class="${cls}"><td>${k}</td><td class="${v < 0 ? 'neg' : ''}">${typeof v === 'number' ? rm(v) : v}</td></tr>`;
    $('sumTitle').textContent = gameOver ? `Day ${r.day} – Bankrupt! 💸` : `Day ${r.day} complete 🌇`;
    $('sumBody').innerHTML = `<div class="sumcols"><table>
      ${row('Deliveries', `${r.delivered} (${r.late} late, ${r.failed} failed)`)}
      ${row('Distance ridden', r.km.toFixed(1) + ' km')}
      ${row('Delivery fees', r.fees)}
      ${row('Tips', r.tips)}
      ${row('Food bought (cash orders)', -r.food)}
      ${row('Food paid back by customers', r.reimb)}
      ${r.unfinishedCash ? row('Undelivered food (you ate it)', -r.unfinishedCash) : ''}
      ${row('Rating', r.rating.toFixed(2) + ' ★')}
    </table><table>
      ${row(`Fuel (${r.fuelL.toFixed(1)} L)`, -r.fuelRM)}
      ${r.tow ? row('Tow truck', -r.tow) : ''}
      ${r.penalty ? row('Refund penalties', -r.penalty) : ''}
      ${row('Cash in pocket', r.cashOnHand)}
      ${row('App payout (cashless)', r.payout)}
      ${row('Rent + bike loan + makan', -r.expenses)}
      ${row(`Bike repair (${r.crashes} crashes)`, -r.repair)}
      ${row('Savings carried over', r.after, 'total')}
      ${row("Today's profit", r.profit)}
    </table></div>`;
    $('btnSumGarage').classList.toggle('hidden', !!gameOver);
    $('btnNext').textContent = gameOver ? 'Start over' : `Day ${r.day + 1} ▶`;
  }

  garage(save, previewId, mode = 'bikes', customDraft = '') {
    const owned = save.ownedBikes || ['kapchai110'];
    const ownedPlates = save.ownedPlates || [DEFAULT_PLATE];
    const curPlate = save.plate || DEFAULT_PLATE;
    const sp = getBikeSpecs(save, previewId);
    const b = sp.def;
    const isOwned = owned.includes(b.id);
    const isEquipped = save.bike === b.id;

    $('gModeBikes').classList.toggle('sel', mode === 'bikes');
    $('gModePlates').classList.toggle('sel', mode === 'plates');
    $('garCash').textContent = `Savings: ${rm(save.cash)} · Plate: ${curPlate}`;

    if (mode === 'plates') {
      const draft = sanitizePlate(customDraft);
      const draftOwned = draft.length >= 2 && ownedPlates.includes(draft);
      const draftCost = customPlatePrice(draft);
      $('garagePreviewHint').textContent = `🪪 Rear 3D Plate Preview: ${draft.length >= 2 ? draft : curPlate}`;
      $('garBikes').innerHTML = '';

      const allPlates = [...PLATES];
      for (const p of ownedPlates) {
        if (!allPlates.some(x => x.p === p)) allPlates.unshift({ p, tag: 'Custom JPJ plate', price: 0 });
      }
      const cards = allPlates.map((item) => {
        const ow = ownedPlates.includes(item.p), eq = curPlate === item.p;
        let btn = '';
        if (eq) btn = `<button class="upgBtn" disabled>✔ Active</button>`;
        else if (ow) btn = `<button class="upgBtn" data-pequip="${item.p}">Equip</button>`;
        else btn = `<button class="upgBtn" data-pbuy="${item.p}" ${save.cash >= item.price ? '' : 'disabled'}>${rm(item.price)}</button>`;
        return `<div class="plateCard ${eq ? 'eq' : ''}">
          <div><span class="jpjBadge">${item.p}</span><div class="plateMeta">${item.tag}</div></div>
          ${btn}
        </div>`;
      }).join('');

      let customBtn = '';
      if (draft.length < 2) customBtn = `<button class="upgBtn" disabled>Type 2–9 chars</button>`;
      else if (curPlate === draft) customBtn = `<button class="upgBtn" disabled>✔ Active</button>`;
      else if (draftOwned) customBtn = `<button class="upgBtn" data-pequip="${draft}">Equip ${draft}</button>`;
      else customBtn = `<button class="upgBtn" id="btnBuyCustomPlate" data-pcustom="1" ${save.cash >= draftCost ? '' : 'disabled'}>Buy · ${rm(draftCost)}</button>`;

      $('garDetail').innerHTML = `<div class="plateCustom">
          <input id="inpCustomPlate" class="plateInput" type="text" maxlength="9" placeholder="CUSTOM (e.g. MLK 77)" value="${draft}" />
          ${customBtn}
          <div style="width:100%;font-size:10px;opacity:.75">JPJ pricing: 3–4 digits RM40 · 2 digits RM95 · 1 digit / pure letters RM180</div>
        </div>
        <div class="plateGrid">${cards}</div>`;
      return;
    }

    $('garagePreviewHint').textContent = `🛵 ${b.name}${isEquipped ? ' (Equipped)' : isOwned ? ' (Owned)' : ` (${rm(b.price)})`}`;

    $('garBikes').innerHTML = BIKES.map((m) => {
      const ow = owned.includes(m.id), eq = save.bike === m.id;
      const badge = eq ? '✔ Equipped' : ow ? 'Owned' : rm(m.price);
      return `<button class="garTab ${m.id === b.id ? 'sel' : ''}" data-gtab="${m.id}">${m.name}<small>${badge}</small></button>`;
    }).join('');

    let actionBtn = '';
    if (isEquipped) {
      const needL = Math.max(0, sp.tank - save.fuel);
      const fillCost = +(needL * CFG.FUEL_PRICE).toFixed(2);
      actionBtn = needL > 0.05
        ? `<button class="upgBtn" data-gfuel="1" ${save.cash < 0.5 ? 'disabled' : ''}>⛽ Fill tank (${rm(Math.min(save.cash, fillCost))})</button>`
        : `<button class="upgBtn" disabled>✔ Equipped · Tank Full</button>`;
    } else if (isOwned) {
      actionBtn = `<button class="upgBtn" data-gequip="${b.id}">🛵 Equip Bike</button>`;
    } else {
      const canBuy = save.cash >= b.price;
      actionBtn = `<button class="upgBtn" data-gbuy="${b.id}" ${canBuy ? '' : 'disabled'}>Buy · ${rm(b.price)}</button>`;
    }

    const tankPct = Math.min(100, (sp.tank / 12.4) * 100);
    const spdKmh = Math.round(sp.maxSpeed * 3.6);
    const boostKmh = Math.round(sp.boostSpeed * 3.6);
    const spdPct = Math.min(100, (sp.maxSpeed / 35) * 100);
    const hndPct = Math.min(100, ((sp.handling - 0.85) / 0.8) * 100);

    const upgRows = Object.entries(UPGRADES).map(([key, u]) => {
      const lv = sp.levels[key] || 0;
      const maxLv = u.costs.length;
      const pips = Array.from({ length: maxLv }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      const cost = lv < maxLv ? u.costs[lv] : 0;
      let btn = '';
      if (!isOwned) btn = `<button class="upgBtn" disabled>Buy bike first</button>`;
      else if (lv >= maxLv) btn = `<button class="upgBtn" disabled>MAX</button>`;
      else btn = `<button class="upgBtn" data-gupg="${key}" ${save.cash >= cost ? '' : 'disabled'}>Upgrade · ${rm(cost)}</button>`;
      return `<div class="upgRow">
        <div><b>${u.name} <span class="upgPips">${pips}</span></b><small>${lv ? u.desc(lv) : 'Stock parts'} ${lv < maxLv ? `→ Next: ${u.desc(lv + 1)}` : ''}</small></div>
        ${btn}
      </div>`;
    }).join('');

    $('garDetail').innerHTML = `<div class="garInfo">
        <div class="garTitleRow">
          <div><b>${b.name}</b><div class="sub2">${b.tag}</div></div>
          ${actionBtn}
        </div>
        <div class="garStats">
          <span>⛽ Tank</span><div class="garBar"><div style="width:${tankPct}%"></div></div><b>${sp.tank.toFixed(1)} L</b>
          <span>⚡ Speed</span><div class="garBar"><div style="width:${spdPct}%"></div></div><b>${spdKmh}/${boostKmh}</b>
          <span>🛞 Handling</span><div class="garBar"><div style="width:${hndPct}%"></div></div><b>${Math.round(sp.handling * 100)}%</b>
        </div>
      </div>
      <div class="upgList">${upgRows}</div>`;
  }

  authBar(user, save, popupFallbackUrl = '') {
    const st = getRiderStats(save);
    const bar = $('authBar');
    if (user) {
      const av = user.photoURL ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer" />` : '';
      bar.innerHTML = `${av}<span><b>${esc(user.displayName || 'Melaka Rider')}</b> · ${tierBadge(st.title.id)} <b>${st.score}</b> pts · ☁️ Cloud Synced</span>
        <button id="btnSignOut" class="outbtn">Sign out</button>`;
      $('btnSignOut').onclick = () => this.g.signOut();
    } else {
      const ext = popupFallbackUrl
        ? ` <a class="extlink" href="${esc(popupFallbackUrl)}" target="_blank" rel="noopener noreferrer">Open in Browser to Sign In</a>`
        : '';
      bar.innerHTML = `<span>${tierBadge(st.title.id)} <b>${st.score}</b> pts · Save progress &amp; rank globally:</span>
        <button id="btnSignIn" class="googlebtn">G Sign in with Google</button>${ext}`;
      $('btnSignIn').onclick = () => this.g.signIn();
    }
  }

  leaderboard(entries, user, save, errMsg = '') {
    const st = getRiderStats(save);
    const nextTxt = st.nextTitle
      ? `Next: <b>${st.nextTitle.id}</b> at ${st.nextTitle.min} pts (${Math.round(st.pct)}%)`
      : 'MAX RANK REACHED!';
    $('lbMyTier').innerHTML = `Your Rank: ${tierBadge(st.title.id)} <b>${st.title.sub}</b> · <b>${st.score}</b> pts · ${nextTxt}`;
    $('lbTiers').innerHTML = RIDER_TITLES.map((t) => `
      <div class="lbTierCard ${t.id === st.title.id ? 'cur' : ''}">
        <div>${tierBadge(t.id)}</div>
        <div style="margin-top:2px;font-weight:700">${t.min}+ pts</div>
        <div style="opacity:.75">${t.sub}</div>
      </div>`).join('');

    const box = $('lbList');
    if (errMsg) {
      box.innerHTML = `<div class="empty">⚠️ ${esc(errMsg)}</div>`;
      return;
    }
    if (!entries) {
      box.innerHTML = '<div class="empty">Loading global leaderboard…</div>';
      return;
    }
    if (!entries.length) {
      box.innerHTML = '<div class="empty">No riders on the leaderboard yet. Sign in with Google &amp; finish a shift to claim #1!</div>';
      return;
    }
    box.innerHTML = entries.map((e, i) => {
      const me = user && e.uid === user.uid;
      const av = e.photoURL
        ? `<img src="${esc(e.photoURL)}" alt="" referrerpolicy="no-referrer" />`
        : `<div class="av">🛵</div>`;
      return `<div class="lbRow ${me ? 'me' : ''}">
        <div class="rk">#${i + 1}</div>
        ${av}
        <div>
          <div class="nm">${esc(e.displayName)} ${me ? '(You)' : ''}</div>
          <div class="sub3">${esc(e.bikeName)} · ${esc(e.plate)} · Day ${e.day}</div>
        </div>
        <div>${tierBadge(e.title)}</div>
        <div class="sub3" style="text-align:right">${e.deliveries} deliv<br>${Number(e.rating || 5).toFixed(1)}★</div>
        <div class="sc">${e.score}<br><span style="font-size:9px;opacity:.75;color:#fff">pts</span></div>
      </div>`;
    }).join('');
  }
}
