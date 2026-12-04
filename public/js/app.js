/* Giao diện + điều phối trò chơi. Ba màn hình theo hash: #display, #admin, #player (trang chủ khi trống).
 * Dữ liệu đi qua "backend": Firebase (mặc định) hoặc local (?backend=local, dùng cho test.html).
 */
(function () {
  'use strict';
  const C = window.GAME_DATA, G = window.GameLogic, Q = C.questions, LY = G.buildLayout(Q);
  const DUR = C.durationMs, GRACE = C.graceMs, KEYWORD = C.keyword;
  const qs = new URLSearchParams(location.search);
  const LOCAL = qs.get('backend') === 'local';
  const $ = id => document.getElementById(id);
  const app = $('app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const secs = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' giây';
  const view = () => { const h = location.hash.slice(1); return ['display', 'admin', 'player'].includes(h) ? h : ''; };
  const PT = '<path d="M14 0 L4 -2.2 L-2 -11 L-5.5 -11 L-2.5 -2.2 L-9 -2.2 L-11.5 -6.5 L-13.5 -6.5 L-12.5 0 L-13.5 6.5 L-11.5 6.5 L-9 2.2 L-2.5 2.2 L-5.5 11 L-2 11 L4 2.2 Z"/>';
  const PLANE_ICON = `<svg viewBox="-15 -12 30 24" aria-hidden="true">${PT}</svg>`;
  const LOGO = '<img class="vlogo" alt="Vietnam Airlines" src="img/logo-white.png">';

  /* ---------- state ---------- */
  let be = null, conn = 'loading', errMsg = '';
  let S = null, PL = {}, AN = {}, BZ = null;
  const FLIP_STEP = 120, FLIP_MS = 450, ZOOM_MS = 2000; // lật từng ô trái→phải, rồi phóng to chữ hàng dọc 2 giây
  let adminAuthed = false, curGid = null, unA = null, unB = null;
  let solvedShow = false, solvedT = null, lastWinner = null, endSeen = false, endReady = false, endT = null;
  let mounted = null, prevKey = '', seenRev = null, animUntil = {}, rejoinGid = '', sentQn = {}, armed = false, armT = null;
  const now = () => (be ? be.serverNow() : Date.now());
  const remain = () => G.remaining(S, now());
  const adminLive = () => view() === 'admin' && adminAuthed && conn === 'ok';
  let toastT;
  function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); }

  async function boot() {
    if (LOCAL) { be = window.createLocalBackend(); if (window.top === window) document.body.insertAdjacentHTML('beforeend', '<div class="testbar">CHẾ ĐỘ THỬ · không dùng Firebase</div>'); }
    else be = window.createFirebaseBackend ? window.createFirebaseBackend(window.FIREBASE_CONFIG) : null;
    if (!be) { conn = 'noconfig'; refresh(); return; }
    try { await be.init(); } catch (e) { conn = 'err'; errMsg = (e && e.message) || ''; refresh(); return; }
    be.watchState(onState);
    be.watchPlayers(v => { PL = v || {}; onData(); });
    if (be.onConnection) be.onConnection(c => { if (conn === 'ok' || conn === 'offline') { conn = c ? 'ok' : 'offline'; refresh(); } });
    adminAuthed = await be.isAdmin();
    conn = 'ok';
    if (adminLive() && !S) newGame();
    refresh();
  }
  function onState(v) {
    const ns = G.cleanState(v, Q.length);
    if (adminLive() && S && ns && ns.rev <= S.rev) return; // bỏ qua bản sao cũ / tiếng vọng của chính mình
    S = ns;
    syncSubs();
    if (conn === 'ok' && adminLive() && !S) newGame();
    onData();
  }
  /** Đăng ký nghe đáp án / nút đỏ của đúng ván hiện tại (đổi khi có ván mới). */
  function syncSubs() {
    if (!S || S.gid === curGid) return;
    curGid = S.gid; if (unA) unA(); if (unB) unB(); AN = {}; BZ = null;
    unA = be.watchAnswers(curGid, x => { AN = x || {}; onData(); });
    unB = be.watchBuzz(curGid, x => { BZ = x || null; onData(); });
  }
  function onData() { if (adminLive()) adminReact(); refresh(); }

  /* ---------- derived ---------- */
  function roster() {
    if (!S) return [];
    return Object.keys(PL).filter(u => PL[u] && PL[u].gid === S.gid && typeof PL[u].name === 'string' && PL[u].name)
      .map(u => ({ u, name: PL[u].name.slice(0, 24), t: Number(PL[u].t) || 0 }));
  }
  const nameOf = u => (PL[u] && typeof PL[u].name === 'string' && PL[u].name ? PL[u].name.slice(0, 24) : 'Người chơi');
  const ansText = (i, u) => { const r = AN[i] && AN[i][u]; return r && typeof r.a === 'string' ? r.a : null; };
  const board = () => (S ? G.scoreboard(LY, S, AN, C) : { pts: {}, fast: {} });
  const buzzer = () => G.currentBuzz(S, BZ);

  /* ---------- admin ---------- */
  function save() {
    S.rev = (S.rev || 0) + 1;
    syncSubs();
    const body = JSON.parse(JSON.stringify(S));
    be.setState(body).catch(() => { toast('Không lưu được. Hãy đăng nhập lại mã quản trò.'); adminAuthed = false; mounted = null; refresh(); });
    refresh();
  }
  function newGame() { S = G.freshState(S ? S.rev : 0); save(); }
  function closePause(n) { const qt = S.cur != null && S.qt[S.cur]; if (!qt) return; const last = qt.p[qt.p.length - 1]; if (last && last[1] == null) last[1] = n; }
  function runTimer(ms) { const n = now(); closePause(n); S.timer = { seq: S.timer.seq + 1, rem: ms, paused: false, deadline: n + ms }; }
  function pauseTimer() { const n = now(); const r = remain(); S.timer = { seq: S.timer.seq + 1, rem: r, paused: true, deadline: 0 }; const qt = S.qt[S.cur]; if (qt) qt.p = qt.p.concat([[n, null]]); }
  function stopTimer() { S.timer = { seq: S.timer.seq + 1, rem: 0, paused: true, deadline: 0 }; }
  function A_open(i) {
    if (!S || S.opened.includes(i) || ['question', 'ended'].includes(S.phase)) return;
    const n = now();
    S.cur = i; S.curKey = String(i); S.opened = S.opened.concat(i); S.phase = 'question'; S.qn += 1;
    S.qt[i] = { s: n, p: [], e: null }; S.pausedByBuzz = false;
    S.timer = { seq: S.timer.seq + 1, rem: DUR, paused: false, deadline: n + DUR };
    if (buzzer()) { pauseTimer(); S.pausedByBuzz = true; }
    save();
  }
  function A_next() { const left = Q.map((_, i) => i).filter(i => !S.opened.includes(i)); if (!left.length) return toast('Đã mở hết các hàng ngang'); A_open(left[Math.floor(Math.random() * left.length)]); }
  function A_reveal() {
    if (!S || S.phase !== 'question') return;
    const n = now(); const qt = S.qt[S.cur];
    closePause(n); if (qt) qt.e = S.timer.paused ? n : Math.min(n, S.timer.deadline);
    S.phase = 'reveal'; if (!S.revealed.includes(S.cur)) S.revealed = S.revealed.concat(S.cur);
    stopTimer(); S.pausedByBuzz = false; save();
  }
  function A_pause() { if (!S || S.phase !== 'question') return; if (S.timer.paused) runTimer(S.timer.rem); else pauseTimer(); S.pausedByBuzz = false; save(); }
  /** Chấm yêu cầu giải hàng dọc. Đúng: ghi nhận người giải, trò chơi VẪN tiếp tục các hàng ngang
   *  (từ khóa chỉ công bố khi kết thúc). Sai: người đó bị loại. Sau đó mở lại nút cho người khác. */
  function A_judge(ok) {
    const u = buzzer(); if (!u) return;
    if (ok) { S.winner = u; S.winnerName = nameOf(u); }
    else S.elim = Object.assign({}, S.elim, { [u]: true });
    // chấm xong: về màn hình chờ, chưa có câu hỏi; quản trò tự mở câu tiếp theo
    S.phase = 'lobby'; S.cur = null; S.curKey = ''; S.pausedByBuzz = false; stopTimer();
    save();
    be.clearBuzz(S.gid).catch(() => {});
  }
  function A_end() { if (S.phase === 'question') { const qt = S.qt[S.cur]; closePause(now()); if (qt) qt.e = now(); } S.phase = 'ended'; S.revealed = Q.map((_, i) => i); stopTimer(); save(); if (BZ) be.clearBuzz(S.gid).catch(() => {}); }
  /** Reset game: ván mới + xoá TOÀN BỘ người chơi, mọi người phải đăng ký lại. */
  function A_reset() {
    const old = S && S.gid;
    // xoá người chơi TRƯỚC rồi mới tạo ván mới
    be.clearPlayers().catch(() => toast('Không xoá được danh sách người chơi.')).then(() => {
      newGame(); if (old) be.clearRound(old).catch(() => {});
      toast('Đã reset: xoá toàn bộ người chơi, mọi người đăng ký lại.');
    });
  }
  function A_ov(i, u) { const cur = G.isCorrect(LY, S, i, u, ansText(i, u)); S.ov = Object.assign({}, S.ov, { [i]: Object.assign({}, S.ov[i] || {}, { [u]: !cur }) }); save(); }
  function adminReact() {
    if (!S) return;
    if (S.phase === 'question' && !S.timer.paused && buzzer()) { pauseTimer(); S.pausedByBuzz = true; save(); }
  }
  setInterval(() => { if (adminLive() && S && S.phase === 'question' && !S.timer.paused && now() >= S.timer.deadline) A_reveal(); tick(); }, 200);

  /* ---------- render ---------- */
  function refresh() {
    const v = view();
    if (mounted !== v) {
      mounted = v; prevKey = '';
      document.title = v === 'display' ? 'Ô chữ · Trình chiếu' : v === 'admin' ? 'Ô chữ · Quản trò' : v === 'player' ? 'Ô chữ · Người chơi' : 'Ô chữ Vietnam Airlines';
      app.innerHTML = v === 'display' ? mountD() : v === 'admin' ? mountA() : v === 'player' ? mountP() : mountH();
    }
    if (v === 'display') updD(); else if (v === 'admin') updA(); else if (v === 'player') updP();
    tick();
  }
  function connMsg() {
    return conn === 'noconfig' ? 'Chưa cấu hình Firebase. Trên Vercel: Settings → Environment Variables, thêm 7 biến FIREBASE_* rồi Redeploy. Có thể mở test.html để chơi thử.'
      : conn === 'err' ? 'Không kết nối được Firebase. Kiểm tra đã bật Anonymous Authentication. ' + errMsg
        : conn === 'offline' ? 'Mất kết nối mạng, đang thử lại…' : conn === 'loading' ? 'Đang kết nối…' : '';
  }

  function mountH() {
    return `<div class="H"><div class="Hb">${LOGO}</div><div class="Hin">
<h1>${esc(C.title)}</h1><p>${Q.length} hàng ngang, mỗi hàng giữ một chữ cái của từ khóa hàng dọc. Mỗi câu có ${DUR / 1000} giây.</p>
<nav class="Hnav"><a class="Hc g" href="#display"><b>Màn hình trình chiếu</b><span>Mở trên máy tính nối máy chiếu</span></a>
<a class="Hc" href="#player"><b>Người chơi</b><span>Nhập tên và trả lời trên điện thoại</span></a>
<a class="Hc" href="#admin"><b>Quản trò</b><span>Cần mã để điều khiển trò chơi</span></a></nav></div></div>`;
  }

  /* --- ô chữ dùng chung cho màn chiếu (px='d') và điện thoại (px='p') --- */
  function gridHTML(px) {
    let cells = `<div class="kh" style="grid-row:1;grid-column:${LY.offset + 2}">${PLANE_ICON}</div>`;
    Q.forEach((x, i) => {
      cells += `<div class="rn" id="${px}rn${i}" style="grid-row:${i + 2};grid-column:1">${i + 1}</div>`;
      const n = LY.letters[i].length;
      LY.letters[i].forEach((ch, j) => { cells += `<div class="c" id="${px}c${i}_${j}" style="grid-row:${i + 2};grid-column:${LY.start[i] + j + 2};--d:${j * FLIP_STEP}ms;--z:${(n - 1) * FLIP_STEP + FLIP_MS}ms"></div>`; });
    });
    return `<div class="grid" style="--cols:${LY.cols}">${cells}</div>`;
  }
  /** Chữ người chơi đang gõ, tách theo từng ô (giữ dấu, bỏ khoảng trắng/ký tự lạ). */
  const typedLetters = v => Array.from(String(v || '').normalize('NFC').toUpperCase().replace(/[^\p{L}\p{N}]/gu, ''));
  /** Tô ô chữ: hàng đã mở hiện đáp án; hàng `cur` đang hỏi; `typed` điền vào hàng đang hỏi. */
  function paintGrid(px, cur, typed, anim) {
    if (!$(px + 'rn0')) return;
    const rev = new Set(S ? S.revealed : []); const t = Date.now();
    if (anim) { if (seenRev === null) seenRev = new Set(rev); rev.forEach(i => { if (!seenRev.has(i)) animUntil[i] = t + (LY.letters[i].length - 1) * FLIP_STEP + FLIP_MS + ZOOM_MS + 300; seenRev.add(i); }); }
    Q.forEach((x, i) => {
      const open = rev.has(i), nw = anim && open && (animUntil[i] || 0) > t;
      const tl = i === cur && typed && !open ? typed : null; const over = !!(tl && tl.length > LY.letters[i].length);
      const rn = $(px + 'rn' + i), rc = 'rn' + (i === cur ? ' on' : ''); if (rn.className !== rc) rn.className = rc;
      LY.letters[i].forEach((ch, j) => {
        const c = $(px + 'c' + i + '_' + j);
        const cl = 'c' + (j === x.k - 1 ? ' k' : '') + (open ? ' o' : '') + (nw ? ' f' : '') + (i === cur ? ' on' : '') + (tl && tl[j] ? ' t' : '') + (over ? ' over' : '');
        if (c.className !== cl) c.className = cl; const tx = open ? ch : (tl && tl[j]) || ''; if (c.textContent !== tx) c.textContent = tx;
      });
    });
  }

  /* --- projector --- */
  function mountD() {
    return `<div class="D"><header class="Dh"><div class="brand">${LOGO}</div><h1 class="ttl">${esc(C.title)}</h1><div class="dJoin" id="dJoin"></div></header>
<section class="Dq" id="dQ"></section>
<main class="Dm"><div class="gwrap">${gridHTML('d')}<div class="qrbig" id="dQrBig" hidden></div></div>
<aside class="side"><h3>Người chơi <span id="dCount">0</span></h3><div class="kwsolved" id="dKw" hidden></div><div class="fast" id="dFast"></div><ol class="plist" id="dList"></ol><div class="flog" id="dLog"></div></aside></main>
<div id="dBuzz"></div><div id="dWin"></div></div>`;
  }
  function joinLink() { return location.origin + location.pathname + (LOCAL ? location.search.replace(/([?&])u=[^&]*&?/, '$1').replace(/[?&]$/, '') : '') + '#player'; }
  function qrImg() {
    if (!/^https?:$/.test(location.protocol) || typeof window.qrcode !== 'function') return '';
    try { const q = window.qrcode(0, 'M'); q.addData(joinLink()); q.make(); return `<img alt="Mã QR vào trò chơi" src="${q.createDataURL(6, 2)}">`; } catch (e) { return ''; }
  }
  let RW = 1000;
  function drawRoute() {
    const w = $('dRw'); if (!w) return;
    RW = Math.max(400, Math.round(w.clientWidth / Math.max(1, w.clientHeight) * 90));
    const d = `M20 78 Q${RW / 2} -14 ${RW - 20} 78`;
    w.innerHTML = `<svg viewBox="0 0 ${RW} 90"><path d="${d}" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/><path id="dProg" d="${d}" pathLength="1" fill="none" stroke="#e6b441" stroke-width="4" stroke-linecap="round" stroke-dasharray="0 1"/><circle cx="20" cy="78" r="7" fill="#e6b441"/><circle cx="${RW - 20}" cy="78" r="7" fill="none" stroke="#f4d98f" stroke-width="3"/><g id="dPl" fill="#fff">${PT}</g></svg>`;
    tick();
  }
  addEventListener('resize', () => { if (view() === 'display') drawRoute(); });
  /* Mã QR phóng to: bấm QR / nút Phóng to để mở, che VÙNG Ô CHỮ (cột người chơi vẫn hiện); bấm ra ngoài mã (hoặc Esc) để thu nhỏ */
  function qrZoom(open) {
    const o = $('dQrBig'); if (!o) return;
    if (open) {
      let src = '';
      try { const q = window.qrcode(0, 'M'); q.addData(joinLink()); q.make(); src = q.createDataURL(12, 2); } catch (e) { return; }
      o.innerHTML = `<div class="qrbox"><img alt="Mã QR vào trò chơi" src="${src}"><b>Quét mã để tham gia</b><span>${esc(joinLink().replace(/^https?:\/\//, ''))}</span></div><p class="qrhint">Bấm ra ngoài mã QR để thu nhỏ</p>`;
      o.hidden = false;
    } else { o.hidden = true; o.innerHTML = ''; }
  }
  document.addEventListener('click', e => {
    if (view() !== 'display') return;
    const big = $('dQrBig');
    if (big && !big.hidden) { if (!e.target.closest('.qrbox')) qrZoom(false); return; }
    if (e.target.closest('[data-qrzoom]')) qrZoom(true);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') qrZoom(false); });
  function updD() {
    const cm = connMsg(); const ph = S ? S.phase : 'none'; const qr = qrImg();
    $('dJoin').innerHTML = ph === 'lobby' || ph === 'none' || !qr ? '' : `<span>Tham gia: mở link, chọn <b>Người chơi</b></span><button class="qrmini" type="button" data-qrzoom title="Phóng to mã QR" aria-label="Phóng to mã QR">${qr}<i>⤢</i></button>`;
    const mid = !!(S && ph === 'lobby' && S.qn > 0); // giữa hai câu hỏi (sau khi chấm hàng dọc)
    const key = [ph, S && S.cur, S && S.timer.seq, cm, qr ? 1 : 0, mid, S && S.winner].join('|');
    if (key !== prevKey) {
      prevKey = key; const q = $('dQ');
      if (!cm && mid) q.innerHTML = `<div><div class="lab">Chờ câu hỏi tiếp theo · đã mở ${S.opened.length}/${Q.length} hàng</div><p class="qt">Quản trò sắp mở câu hỏi hàng ngang tiếp theo…</p><p class="sub">${S.winner ? 'Ô chữ hàng dọc đã được giải. Từ khóa sẽ công bố khi kết thúc.' : 'Lúc này có thể bấm nút đỏ để xin giải ô chữ hàng dọc.'}</p></div>${qr ? `<div class="qr" data-qrzoom title="Bấm để phóng to">${qr}<button class="qrz" type="button" data-qrzoom>⤢ Phóng to</button></div>` : ''}`;
      else if (cm || !S || ph === 'lobby') q.innerHTML = `<div><div class="lab">Chuẩn bị cất cánh</div><p class="qt">${esc(cm || (S ? 'Quét mã QR hoặc mở link trò chơi, chọn “Người chơi” và nhập tên để tham gia.' : 'Chờ quản trò mở phòng chơi…'))}</p><p class="sub">${Q.length} hàng ngang · ${DUR / 1000} giây mỗi câu · bấm nút đỏ để xin giải hàng dọc</p></div>${qr ? `<div class="qr" data-qrzoom title="Bấm để phóng to">${qr}<button class="qrz" type="button" data-qrzoom>⤢ Phóng to</button></div>` : ''}`;
      else if (ph === 'question') { const i = S.cur; q.innerHTML = `<div><div class="lab">Hàng ngang số ${i + 1} · ${LY.need[i]} chữ cái</div><p class="qt">${esc(Q[i].q)}</p></div><div class="tnum" id="dT"></div><div class="route" id="dRw"></div>`; drawRoute(); }
      else if (ph === 'reveal') { const i = S.cur; q.innerHTML = `<div><div class="lab">Hàng ngang số ${i + 1} · Hết giờ</div><p class="qt">${esc(Q[i].q)}</p><p class="ans">Đáp án: ${esc(Q[i].a)}</p>${S.winner ? '' : '<p class="sub">Lúc này có thể bấm nút đỏ để xin giải ô chữ hàng dọc.</p>'}</div>`; }
      else q.innerHTML = `<div><div class="lab">Từ khóa hàng dọc</div><p class="ans" style="font-size:2.6em">${esc(KEYWORD)}</p></div>`;
    }
    // ô chữ
    paintGrid('d', S && ph === 'question' ? S.cur : null, null, true);
    // bảng người chơi
    const sb = board();
    const ros = roster().map(p => Object.assign(p, { pts: sb.pts[p.u] || 0 })).sort((a, b) => b.pts - a.pts || a.t - b.t);
    $('dCount').textContent = ros.length;
    const row = S && S.cur != null && (ph === 'question' || ph === 'reveal') ? S.cur : null;
    const f = row != null && ph === 'reveal' ? sb.fast[row] : null;
    const fe = $('dFast');
    if (f) { fe.className = 'fast show'; fe.innerHTML = `<small>Nhanh nhất hàng ${row + 1}</small><b>${esc(nameOf(f.u))}</b><small>${secs(f.ms)} · +${f.pts} điểm · ${f.n} người đúng</small>`; } else fe.className = 'fast';
    const MAX = 14;
    $('dList').innerHTML = ros.slice(0, MAX).map((p, k) => {
      const x = !!S.elim[p.u]; let s = '<span class="s"></span>';
      if (x) s = '<span class="s no">✕</span>';
      else if (row != null) { const a = ansText(row, p.u); if (a) s = ph === 'question' ? '<span class="s dot">•</span>' : (G.isCorrect(LY, S, row, p.u, a) ? '<span class="s ok">✓</span>' : '<span class="s no">✕</span>'); }
      return `<li class="${x ? 'x' : ''}${f && p.u === f.u ? ' top' : ''}"><span class="r">${k + 1}</span><span class="n">${esc(p.name)}</span><span class="p">${p.pts}</span>${s}</li>`;
    }).join('') + (ros.length > MAX ? `<li class="more" style="background:none">và ${ros.length - MAX} người chơi khác</li>` : '') + (ros.length ? '' : '<li class="more" style="background:none">Chưa có ai tham gia</li>');
    const lg = S ? S.opened.filter(i => !(ph === 'question' && i === S.cur)).map(i => { const c = sb.fast[i]; return `<div><i>Hàng ${i + 1}</i><span>${c ? esc(nameOf(c.u)) + ' · ' + secs(c.ms) : 'Không ai đúng'}</span></div>`; }).join('') : '';
    $('dLog').innerHTML = lg ? '<div style="font-weight:700">Nhanh nhất mỗi hàng</div>' + lg : '';
    // xin giải hàng dọc (chỉ 1 người)
    const bu = buzzer(); const bz = $('dBuzz'); const bk = (bu || '') + '|' + (bu ? nameOf(bu) : '') + '|' + (S && S.winner) + '|' + solvedShow;
    if (bz.dataset.k !== bk) {
      bz.dataset.k = bk;
      bz.innerHTML = bu ? `<div class="buzz"><small>XIN GIẢI Ô CHỮ HÀNG DỌC</small><b>${esc(nameOf(bu))}</b><p>Thời gian tạm dừng, mời trả lời</p></div>`
        : solvedShow ? `<div class="buzz ok"><small>ĐÃ GIẢI ĐƯỢC Ô CHỮ HÀNG DỌC</small><b>${esc(S.winnerName || nameOf(S.winner))}</b><p>Từ khóa sẽ được công bố khi kết thúc. Trò chơi tiếp tục!</p></div>` : '';
    }
    // người giải hàng dọc: thông báo 6 giây (không lộ từ khóa) + ghi ở bảng bên phải
    if (S && S.winner && lastWinner !== S.winner) {
      if (lastWinner !== null) { solvedShow = true; clearTimeout(solvedT); solvedT = setTimeout(() => { solvedShow = false; refresh(); }, 6000); }
      lastWinner = S.winner;
    } else if (S && !S.winner) lastWinner = '';
    const kwEl = $('dKw'); const kwTxt = S && S.winner ? 'Hàng dọc đã được giải: ' + (S.winnerName || nameOf(S.winner)) : '';
    if (kwEl.textContent !== kwTxt) { kwEl.textContent = kwTxt; kwEl.hidden = !kwTxt; }
    // màn kết thúc: chờ các ô lật + chữ hàng dọc phóng to xong rồi mới hiện banner từ khóa
    const w = $('dWin');
    if (ph !== 'ended') { endSeen = false; endReady = false; clearTimeout(endT); }
    else if (!endSeen) {
      endSeen = true;
      const wait = Math.max(0, ...Object.values(animUntil)) - Date.now();
      if (wait > 0) endT = setTimeout(() => { endReady = true; refresh(); }, wait + 300); else endReady = true;
    }
    const wk = ph + '|' + endReady + '|' + (S && S.winner) + '|' + ros.slice(0, 3).map(p => p.u + p.pts).join();
    if (w.dataset.k !== wk) {
      w.dataset.k = wk;
      if (ph === 'ended' && endReady) {
        let n = 0; const tiles = KEYWORD.split(' ').map(wd => '<span>' + Array.from(wd).map(c => `<i style="--d:${(n++) * 90}ms">${esc(c)}</i>`).join('') + '</span>').join('');
        const top = ros.slice(0, 3).filter(p => p.pts > 0).map((p, k) => `<li><span>${k + 1}</span><b>${esc(p.name)}</b><em>${p.pts} điểm</em></li>`).join('');
        w.innerHTML = `<div class="win"><div class="wbg"></div><p class="wl">Từ khóa hàng dọc</p><div class="wk">${tiles}</div><h2>${S.winner ? 'Người giải ô chữ hàng dọc: ' + esc(S.winnerName || nameOf(S.winner)) : 'Cảm ơn quý khách đã đồng hành!'}</h2>${top ? `<ol class="podium">${top}</ol>` : ''}</div>`;
      } else w.innerHTML = '';
    }
  }

  /* --- player --- */
  /** Một hàng ngang (câu i) cỡ lớn cho điện thoại người chơi. */
  const ROW = i => `<div class="prow" style="--n:${LY.letters[i].length}" aria-label="Hàng ngang số ${i + 1}">${LY.letters[i].map((_, j) => `<div class="c${j === Q[i].k - 1 ? ' k' : ''}" id="pr${j}"></div>`).join('')}</div>`;
  /** Điền hàng: `open` = hiện đáp án đúng; ngược lại hiện chữ đang gõ. */
  function paintRow(i, typed, open) {
    const n = LY.letters[i].length, over = !open && typed.length > n;
    for (let j = 0; j < n; j++) {
      const c = $('pr' + j); if (!c) return;
      const ch = open ? LY.letters[i][j] : typed[j] || '';
      const cl = 'c' + (j === Q[i].k - 1 ? ' k' : '') + (open ? ' o' : ch ? ' t' : '') + (over ? ' over' : '');
      if (c.className !== cl) c.className = cl; if (c.textContent !== ch) c.textContent = ch;
    }
  }
  function mountP() { return `<div class="M"><header class="Mh">${LOGO}<b>${esc(C.title)}<small id="pWho">Người chơi</small></b><span class="chip" id="pPts" hidden></span></header><div class="wrap"><div id="pBody"></div><div class="buzzbox" id="pBz" hidden><button class="red" id="pBuzz" type="button">Xin giải hàng dọc</button><div class="mute" id="pBuzzS"></div></div></div></div>`; }
  function pMode() {
    const cm = connMsg(); if (cm && conn !== 'offline') return 'conn';
    if (!S) return 'nos';
    const me = PL[be.uid];
    if (!me || me.gid !== S.gid) return 'join';
    if (S.elim[be.uid]) return 'elim';
    return S.phase;
  }
  /** Điền chữ đang gõ (hoặc đáp án đã gửi) vào hàng đang hỏi + đếm số chữ. */
  function paintTyped() {
    const inp = $('pIn'); if (!S || S.cur == null || !inp) return;
    const i = S.cur, sent = ansText(i, be.uid) || sentQn[S.qn];
    const tl = typedLetters(sent || inp.value), need = LY.letters[i].length;
    paintRow(i, tl, false);
    const h = $('pHint');
    if (h) {
      h.textContent = tl.length > need ? `${tl.length}/${need} chữ cái · thừa ${tl.length - need} chữ` : tl.length === need ? `${need}/${need} chữ cái · đủ chữ` : `${tl.length}/${need} chữ cái`;
      h.className = 'hint' + (tl.length === need ? ' ok' : tl.length > need ? ' bad' : '');
    }
  }
  function updP() {
    const me = be && PL[be.uid];
    // Không tự vào lại ván mới: sau Reset game mọi người đăng ký lại từ đầu.
    const m = pMode(); const uid = be && be.uid;
    const key = m + '|' + (S ? S.qn + S.gid : '') + '|' + (m === 'join' && S && rejoinGid === S.gid ? 'rj' : '');
    const b = $('pBody');
    $('pWho').textContent = me && me.name && m !== 'join' ? me.name : 'Người chơi';
    { const on = !!(S && me && !['join', 'conn', 'nos'].includes(m)); $('pPts').hidden = !on; if (on) $('pPts').textContent = (board().pts[uid] || 0) + ' điểm'; }
    if (key !== prevKey) {
      prevKey = key;
      if (m === 'conn') b.innerHTML = `<div class="card"><h2>Đang kết nối</h2><p class="mute">${esc(connMsg())}</p></div>`;
      else if (m === 'nos') b.innerHTML = '<div class="card"><h2>Chờ quản trò</h2><p class="mute">Phòng chơi chưa mở. Trang sẽ tự cập nhật.</p></div>';
      else if (m === 'join') {
        if (rejoinGid === S.gid) { b.innerHTML = '<div class="card"><p class="mute">Đang vào phòng…</p></div>'; }
        else {
          b.innerHTML = `<form class="card" id="pJ"><img class="photo" alt="" src="img/cabin.jpg"><h2>Tham gia trò chơi</h2><label class="f">Tên hiển thị trên màn hình<input class="std" id="pName" maxlength="24" autocomplete="nickname" placeholder="Ví dụ: Lan – Phòng Bán" required></label><button class="btn pri">Vào chơi</button><p class="mute">Mỗi câu có ${DUR / 1000} giây. Trả lời đúng được số điểm bằng số giây còn lại trên đồng hồ: càng nhanh càng nhiều điểm (tối đa ${DUR / 1000}).</p></form>`;
          $('pJ').onsubmit = e => { e.preventDefault(); const n = $('pName').value.trim().slice(0, 24); if (!n) return; rejoinGid = S.gid; updP(); be.setMe(S.gid, n).catch(() => { rejoinGid = ''; toast('Không vào được, thử lại.'); updP(); }); };
          if (me && me.name) $('pName').value = me.name;
        }
      }
      else if (m === 'elim') b.innerHTML = '<div class="card"><h2>Bạn đã dừng cuộc chơi</h2><div class="note r">Đáp án hàng dọc chưa chính xác nên bạn không thể tiếp tục trả lời. Cảm ơn bạn đã tham gia!</div></div>';
      else if (m === 'lobby') b.innerHTML = S.qn > 0
        ? `<div class="card"><h2>Chờ câu hỏi tiếp theo</h2><p class="mute">Đã mở ${S.opened.length}/${Q.length} hàng ngang. Hãy nhìn lên màn hình chính.</p></div>`
        : `<div class="card"><h2>Đã vào phòng</h2><p class="mute">Hãy nhìn lên màn hình chính. Câu hỏi đầu tiên sắp được mở.</p></div>`;
      else if (m === 'question') {
        const i = S.cur;
        b.innerHTML = `<div class="card"><div class="row1"><span class="lab">Hàng ngang số ${i + 1} · ${LY.need[i]} chữ cái</span><span class="tm" id="pT"></span></div><div class="bar"><i id="pBar"></i></div><p class="qt">${esc(Q[i].q)}</p><div id="pPause"></div>${ROW(i)}
<form id="pF" style="display:grid;gap:10px"><input class="big" id="pIn" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" enterkeyhint="send" maxlength="60" placeholder="Nhập đáp án" aria-label="Đáp án"><div class="hint" id="pHint">0/${LY.need[i]} chữ cái</div><button class="btn pri" id="pSend">Gửi đáp án</button></form><div class="sent" id="pSent" hidden></div></div>`;
        $('pIn').oninput = () => paintTyped();
        $('pF').onsubmit = e => {
          e.preventDefault(); const v = $('pIn').value.trim().slice(0, 60);
          if (!v || ansText(i, uid) || sentQn[S.qn]) return;
          sentQn[S.qn] = v; updP();
          be.answer(S.gid, S.curKey, v).catch(() => { delete sentQn[S.qn]; toast('Không gửi được, có thể đã hết giờ.'); updP(); });
        };
      }
      else if (m === 'reveal') b.innerHTML = `<div class="card"><span class="lab">Hàng ngang số ${S.cur + 1} · Hết giờ</span><p class="mute">Đáp án</p>${ROW(S.cur)}<div id="pRes"></div></div>`;
      else if (m === 'ended') {
        const sb = board(), rk = roster().map(p => Object.assign(p, { pts: sb.pts[p.u] || 0 })).sort((a, c) => c.pts - a.pts || a.t - c.t), me2 = rk.findIndex(p => p.u === uid);
        b.innerHTML = `<div class="card"><span class="lab">Trò chơi kết thúc · Từ khóa hàng dọc</span><div class="kw">${esc(KEYWORD)}</div>${S.winner ? `<p>${S.winner === uid ? '<b>Bạn</b> đã giải được ô chữ hàng dọc! 🎉' : 'Người giải ô chữ hàng dọc: <b>' + esc(S.winnerName) + '</b>'}</p>` : ''}<div class="note">Bạn được <b>${sb.pts[uid] || 0} điểm</b>${me2 >= 0 ? ` · xếp hạng ${me2 + 1}/${rk.length}` : ''}</div><p class="mute">Cảm ơn bạn đã đồng hành cùng Vietnam Airlines!</p></div>`;
      }
    }
    if (m === 'question') {
      const a = ansText(S.cur, uid) || sentQn[S.qn];
      $('pIn').disabled = !!a; $('pSend').disabled = !!a;
      const sent = $('pSent'); if (a) { sent.hidden = false; sent.textContent = 'Đã gửi: ' + a; } else sent.hidden = true;
      $('pPause').innerHTML = S.timer.paused ? '<div class="note">Tạm dừng: đang có người xin giải hàng dọc.</div>' : '';
    }
    if (m === 'question') paintTyped(); else if (m === 'reveal') paintRow(S.cur, [], true);
    if (m === 'reveal' && $('pRes')) {
      const i = S.cur, a = ansText(i, uid);
      if (!a) $('pRes').innerHTML = '<p class="mute">Bạn chưa trả lời câu này.</p>';
      else {
        const mine = G.answersFor(LY, S, AN, i, GRACE, DUR).find(r => r.u === uid), ok = !!(mine && mine.ok), f = board().fast[i];
        $('pRes').innerHTML = `<p class="mute">Bạn trả lời: ${esc(a)}</p><div class="res" style="color:${ok ? '#1f9d62' : 'var(--red)'}">${ok ? 'Chính xác!' : 'Chưa đúng'}</div>${ok ? `<div class="note" style="text-align:center">+${mine.pts} điểm · trả lời sau ${secs(mine.ms)}${f && f.u === uid ? ' · nhanh nhất!' : ''}</div>` : ''}`;
      }
    }
    const bz = $('pBz'); const show = ['lobby', 'question', 'reveal'].includes(m); bz.hidden = !show;
    if (show) {
      const btn = $('pBuzz'), s = $('pBuzzS'); const bu = buzzer(), mine = bu === uid, other = !!bu && !mine;
      // chỉ xin giải được GIỮA hai câu hỏi (đã hết giờ / đang chờ câu tiếp theo), không được khi đang hỏi
      const between = m === 'reveal' || (m === 'lobby' && S.qn > 0);
      if (S.winner || bu || !between) { armed = false; clearTimeout(armT); }
      btn.disabled = !!S.winner || !!bu || !between; btn.className = 'red' + (armed ? ' arm' : ''); btn.textContent = armed ? 'Chạm lần nữa để xác nhận' : 'Xin giải hàng dọc';
      s.textContent = S.winner ? (S.winner === uid ? 'Bạn đã giải đúng hàng dọc! Tiếp tục trả lời các hàng ngang nhé.' : 'Hàng dọc đã được ' + S.winnerName + ' giải. Tiếp tục trả lời các hàng ngang nhé.')
        : mine ? 'Đến lượt bạn! Hãy nói to đáp án hàng dọc.' : other ? nameOf(bu) + ' đang xin giải hàng dọc, chờ quản trò chấm.'
          : m === 'question' ? 'Đang có câu hỏi hàng ngang. Chỉ xin giải được khi câu hỏi đã hết giờ.'
            : !between ? 'Mở sau khi có hàng ngang đầu tiên.' : 'Chỉ một người được xin giải mỗi lần. Trả lời sai sẽ bị loại.';
      btn.onclick = () => {
        if (buzzer() || S.winner || !(S.phase === 'reveal' || (S.phase === 'lobby' && S.qn > 0))) return;
        if (!armed) { armed = true; clearTimeout(armT); armT = setTimeout(() => { armed = false; updP(); }, 4000); updP(); return; }
        armed = false; clearTimeout(armT);
        be.buzz(S.gid).catch(() => toast(buzzer() ? 'Đã có người khác xin giải trước bạn.' : 'Không gửi được yêu cầu.')); updP();
      };
    }
  }

  /* --- admin --- */
  function mountA() {
    if (!adminAuthed) return `<div class="M"><header class="Mh">${LOGO}<b>Quản trò<small>${esc(C.title)}</small></b></header><div class="wrap"><form class="card" id="aL"><h2>Nhập mã quản trò</h2><input class="big" id="aPin" autocomplete="off" autocapitalize="characters" aria-label="Mã quản trò"><div class="mute" id="aErr">${esc(connMsg())}</div><button class="btn pri">Đăng nhập</button></form></div></div>`;
    return `<div class="M"><header class="Mh">${LOGO}<b>Quản trò<small id="aPh"></small></b></header><div class="wrap">
<div id="aWarn"></div><div id="aBuzz"></div>
<section class="card" id="aNow"></section>
<section class="card"><button class="btn gold" id="aNext" style="min-height:64px;font-size:19px">Câu hỏi hàng ngang kế tiếp</button><div class="grid2"><button class="btn sm" id="aRev">Hết giờ · mở đáp án</button><button class="btn sm" id="aPause">Tạm dừng</button></div><div><p class="mute" style="margin-bottom:6px">Hoặc chọn hàng cụ thể</p><div class="chips" id="aChips"></div></div></section>
<section class="card"><div class="row1"><h2 style="font-size:18px">Câu trả lời</h2><span class="mute" id="aAC"></span></div><p class="mute">Chạm ✓/✕ để chấm lại nếu người chơi gõ khác chính tả.</p><div class="alist" id="aAns"></div></section>
<section class="card"><div class="row1"><h2 style="font-size:18px">Người chơi</h2><span class="mute" id="aPC"></span></div><div class="alist" id="aPl"></div></section>
<section class="card"><details><summary>Xem từ khóa hàng dọc</summary><div class="kw" style="margin-top:8px">${esc(KEYWORD)}</div><p class="mute">Các chữ hàng dọc: ${LY.keyLetters.map(esc).join(' · ')}</p></details></section>
<section class="card"><h2 style="font-size:18px">Điều khiển ván chơi</h2><p class="mute">Link cho người chơi: <span style="overflow-wrap:anywhere">${esc(joinLink())}</span></p>
<div class="grid2"><button class="btn sm" id="aEnd" type="button">Kết thúc · công bố từ khóa</button><button class="btn sm no" id="aReset" type="button">Reset game</button></div><p class="mute">Reset game xoá toàn bộ kết quả và <b>toàn bộ người chơi</b>; mọi người phải đăng ký lại từ đầu.</p></section></div></div>`;
  }
  function twoTap(btn, label, fn) { let t = null; btn.onclick = () => { if (btn.dataset.arm) { clearTimeout(t); delete btn.dataset.arm; btn.textContent = label; fn(); return; } btn.dataset.arm = '1'; btn.textContent = 'Chạm lần nữa để xác nhận'; t = setTimeout(() => { delete btn.dataset.arm; btn.textContent = label; }, 3500); }; }
  function updA() {
    if (!adminAuthed) {
      const f = $('aL'); if (f && !f.dataset.b) {
        f.dataset.b = 1;
        f.onsubmit = async e => {
          e.preventDefault(); if (conn !== 'ok') return;
          const ok = await be.adminLogin($('aPin').value.trim().toUpperCase());
          if (!ok) { $('aErr').textContent = 'Mã chưa đúng.'; $('aErr').dataset.pin = '1'; return; }
          adminAuthed = true;
          try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); } catch (x) { /* ignore */ }
          mounted = null; if (!S) newGame(); refresh();
        };
      } else if (f && $('aErr').dataset.pin !== '1') $('aErr').textContent = connMsg();
      return;
    }
    if (!$('aNext').dataset.b) {
      $('aNext').dataset.b = 1;
      $('aNext').onclick = () => { if (S && S.opened.length >= Q.length) A_end(); else A_next(); }; $('aRev').onclick = A_reveal; $('aPause').onclick = A_pause;
      twoTap($('aEnd'), 'Kết thúc · công bố từ khóa', A_end); twoTap($('aReset'), 'Reset game', A_reset);
      $('aChips').onclick = e => { const b = e.target.closest('button[data-i]'); if (b) A_open(+b.dataset.i); };
      $('aAns').onclick = e => { const b = e.target.closest('button[data-u]'); if (b && S && S.cur != null) A_ov(S.cur, b.dataset.u); };
    }
    const cm = connMsg(); $('aWarn').innerHTML = cm ? `<div class="note r">${esc(cm)}</div>` : '';
    if (!S) { $('aNow').innerHTML = '<p class="mute">Đang khởi tạo phòng chơi…</p>'; return; }
    const ph = S.phase;
    const PH = { lobby: 'Chờ bắt đầu', question: S.timer.paused ? 'Tạm dừng' : 'Đang hỏi', reveal: 'Đã mở đáp án', ended: 'Đã kết thúc' };
    $('aPh').textContent = PH[ph] + ' · ' + S.opened.length + '/' + Q.length + (S.winner ? ' · hàng dọc ✓' : '');
    const bu = buzzer(); const bk = (bu || '') + '|' + (S.winner || ''); const ab = $('aBuzz');
    if (ab.dataset.k !== bk) {
      ab.dataset.k = bk;
      ab.innerHTML = bu ? `<section class="card abuzz"><span class="mute">Xin giải ô chữ hàng dọc</span><b>${esc(nameOf(bu))}</b><span class="mute">Đáp án đúng: ${esc(KEYWORD)}</span><div class="grid2"><button class="btn ok" id="aY" type="button">ĐÚNG</button><button class="btn" id="aN" type="button" style="background:#fff;color:var(--red)">SAI · loại</button></div><span class="mute">Đúng hay sai, trò chơi vẫn tiếp tục các hàng ngang.</span></section>`
        : S.winner ? `<div class="note">Hàng dọc đã được giải bởi <b>${esc(S.winnerName || nameOf(S.winner))}</b>. Từ khóa sẽ hiện trên màn chiếu khi bấm <b>Kết thúc</b>.</div>` : '';
      if (bu) { $('aY').onclick = () => A_judge(true); $('aN').onclick = () => A_judge(false); }
    }
    const i = S.cur; const nk = [ph, i, S.timer.seq].join('|'); const an = $('aNow');
    if (an.dataset.k !== nk) {
      an.dataset.k = nk;
      an.innerHTML = ph === 'lobby' && S.qn > 0 ? `<span class="lab">Chờ câu hỏi tiếp theo · đã mở ${S.opened.length}/${Q.length}</span><p>Màn chiếu đang ở màn hình chờ. Bấm <b>Câu hỏi hàng ngang kế tiếp</b> khi sẵn sàng.</p>`
        : i == null || ph === 'lobby' ? '<span class="lab">Sẵn sàng</span><p>Mở màn hình trình chiếu, cho người chơi vào rồi bấm <b>Câu hỏi hàng ngang kế tiếp</b>.</p>'
        : `<div class="row1"><span class="lab">Hàng ${i + 1} · ${LY.need[i]} chữ cái</span><span class="big2" id="aT"></span></div><p class="qt">${esc(Q[i].q)}</p><div class="note">Đáp án: <b>${esc(Q[i].a)}</b> · chữ hàng dọc: <b>${esc(LY.keyLetters[i])}</b></div>`;
    }
    if (ph !== 'question' && $('aT')) $('aT').textContent = ph === 'reveal' ? 'Hết giờ' : '';
    const allDone = S.opened.length >= Q.length && ph !== 'question';
    $('aNext').textContent = allDone && ph !== 'ended' ? 'Kết thúc · công bố từ khóa' : 'Câu hỏi hàng ngang kế tiếp';
    $('aNext').disabled = ['question', 'ended'].includes(ph) || !!bu; // chấm xong yêu cầu hàng dọc rồi mới mở câu tiếp
    $('aRev').disabled = ph !== 'question'; $('aPause').disabled = ph !== 'question';
    $('aPause').textContent = ph === 'question' && S.timer.paused ? 'Tiếp tục' : 'Tạm dừng';
    $('aChips').innerHTML = Q.map((_, k) => `<button type="button" data-i="${k}" ${S.opened.includes(k) || ['question', 'ended'].includes(ph) ? 'disabled' : ''} aria-label="Mở hàng ${k + 1}">${k + 1}</button>`).join('');
    const ros = roster();
    if (i != null) {
      const rows = G.answersFor(LY, S, AN, i, GRACE, DUR);
      $('aAC').textContent = `${rows.length}/${ros.length} trả lời · ${rows.filter(r => r.ok).length} đúng`;
      $('aAns').innerHTML = rows.map(r => `<div class="ai"><div><b>${esc(nameOf(r.u))}</b><span>${esc(r.a)}</span></div><em>${secs(r.ms)}${r.ok ? ' · +' + r.pts : ''}</em><button type="button" data-u="${esc(r.u)}" class="${r.ok ? 'y' : 'n'}" aria-label="Chấm lại">${r.ok ? '✓' : '✕'}</button></div>`).join('') || '<p class="mute">Chưa có câu trả lời.</p>';
    } else { $('aAC').textContent = ''; $('aAns').innerHTML = '<p class="mute">Chưa mở hàng nào.</p>'; }
    const sb = board(); const pl = ros.map(p => Object.assign(p, { pts: sb.pts[p.u] || 0 })).sort((a, b) => b.pts - a.pts || a.t - b.t);
    $('aPC').textContent = pl.length + ' người · ' + Object.keys(S.elim).length + ' bị loại';
    $('aPl').innerHTML = pl.map(p => `<div class="ai" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${esc(p.name)}</b>${S.elim[p.u] ? '<span style="color:var(--red)">Bị loại</span>' : ''}</div><em>${p.pts} điểm</em></div>`).join('') || '<p class="mute">Chưa có người chơi.</p>';
  }

  /* --- đồng hồ, chạy 5 lần/giây --- */
  function tick() {
    const v = view(); if (!S || S.phase !== 'question') return;
    const r = remain(), s = Math.ceil(r / 1000), f = 1 - r / DUR;
    if (v === 'display') {
      const t = $('dT'); if (t) { t.innerHTML = `${s}<small>${S.timer.paused ? 'TẠM DỪNG' : 'GIÂY'}</small>`; t.className = 'tnum' + (s <= 10 ? ' low' : ''); }
      const pr = $('dProg'), pl = $('dPl');
      if (pr && pl) {
        pr.setAttribute('stroke-dasharray', f + ' 1');
        const u = f, x = (1 - u) * (1 - u) * 20 + 2 * (1 - u) * u * RW / 2 + u * u * (RW - 20), y = (1 - u) * (1 - u) * 78 + 2 * (1 - u) * u * -14 + u * u * 78;
        const dy = 2 * (1 - u) * -92 + 2 * u * 92;
        pl.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(Math.atan2(dy, RW - 40) * 180 / Math.PI).toFixed(1)}) scale(2.2)`);
      }
    } else if (v === 'player') {
      const t = $('pT'); if (t) { t.textContent = s + 's'; t.className = 'tm' + (s <= 10 ? ' low' : ''); }
      const b = $('pBar'); if (b) b.style.width = (r / DUR * 100) + '%';
    } else if (v === 'admin') { const t = $('aT'); if (t) t.textContent = s + 's'; }
  }

  addEventListener('hashchange', () => { seenRev = null; refresh(); });
  refresh();
  boot();
})();
