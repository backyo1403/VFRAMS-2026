/* Logic lõi của trò chơi: hàm thuần, không phụ thuộc giao diện hay Firebase.
 * Dùng được trong trình duyệt (window.GameLogic) và Node (require) để test.
 */
(function (root) {
  'use strict';

  /** Chuẩn hoá đáp án: bỏ dấu, Đ→D, viết hoa, bỏ mọi ký tự không phải chữ/số. */
  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[đĐ]/g, 'D').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /** Dựng bố cục ô chữ từ danh sách câu hỏi. */
  function buildLayout(questions) {
    const letters = questions.map(x => Array.from(x.a.normalize('NFC').replace(/\s+/g, '')));
    questions.forEach((x, i) => {
      if (!(x.k >= 1 && x.k <= letters[i].length)) throw new Error('Câu ' + (i + 1) + ': vị trí chữ hàng dọc k không hợp lệ');
    });
    const offset = Math.max(...questions.map(x => x.k - 1));
    const start = questions.map(x => offset - (x.k - 1));
    const cols = Math.max(...letters.map((l, i) => start[i] + l.length));
    return {
      letters,
      accepted: questions.map(x => [x.a].concat(x.alt || []).map(norm)),
      need: questions.map(x => norm(x.a).length),
      keyLetters: letters.map((l, i) => l[questions[i].k - 1]),
      offset, start, cols
    };
  }

  /** Tổng thời gian tạm dừng (ms) trước thời điểm t. pauses: [[from, to|null], ...] */
  function pausedBefore(pauses, t) {
    let sum = 0;
    for (const p of toArray(pauses)) {
      const a = Number(p && p[0]), b = p && p[1] != null ? Number(p[1]) : Infinity;
      if (!isFinite(a) || t <= a) continue;
      sum += Math.min(t, b) - a;
    }
    return sum;
  }

  /** Thời gian trả lời (ms) tính từ lúc mở câu, đã trừ thời gian tạm dừng. */
  function elapsed(qt, t) {
    return Math.max(0, t - Number(qt.s) - pausedBefore(qt.p, t));
  }

  /** Firebase lưu mảng thành object {0:..,1:..}; mảng rỗng biến mất. Đưa về mảng. */
  function toArray(v) {
    if (Array.isArray(v)) return v.filter(x => x != null);
    if (v && typeof v === 'object') return Object.keys(v).sort((a, b) => a - b).map(k => v[k]).filter(x => x != null);
    return [];
  }

  function freshState(rev) {
    return {
      rev: rev || 0, gid: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      phase: 'lobby', cur: null, curKey: '', qn: 0, opened: [], revealed: [],
      timer: { seq: 0, rem: 0, paused: true, deadline: 0 },
      qt: {}, elim: {}, ov: {}, winner: '', winnerName: '', pausedByBuzz: false
    };
  }

  /** Làm sạch state đọc từ database (dữ liệu không tin cậy). */
  function cleanState(d, nQ) {
    if (!d || typeof d !== 'object') return null;
    const isIdx = i => Number.isInteger(i) && i >= 0 && i < nQ;
    // Firebase trả object có khóa số liên tiếp ({0:..,1:..}) dưới dạng mảng → đổi lại thành object
    const obj = v => {
      if (Array.isArray(v)) { const o = {}; v.forEach((x, i) => { if (x != null) o[i] = x; }); return o; }
      return (v && typeof v === 'object') ? v : {};
    };
    const s = Object.assign(freshState(0), d);
    s.rev = Number(s.rev) || 0;
    s.opened = toArray(s.opened).map(Number).filter(isIdx);
    s.revealed = toArray(s.revealed).map(Number).filter(isIdx);
    s.cur = isIdx(Number(s.cur)) && s.cur !== null && s.cur !== '' ? Number(s.cur) : null;
    s.qn = Number(s.qn) || 0;
    if (s.phase === 'won') s.phase = 'reveal'; // bản cũ
    if (!['lobby', 'question', 'reveal', 'ended'].includes(s.phase)) s.phase = 'lobby';
    const t = obj(s.timer);
    s.timer = { seq: Number(t.seq) || 0, rem: Math.max(0, Number(t.rem) || 0), paused: !!t.paused, deadline: Number(t.deadline) || 0 };
    s.qt = obj(s.qt); s.elim = obj(s.elim); s.ov = obj(s.ov);
    for (const k of Object.keys(s.ov)) s.ov[k] = obj(s.ov[k]);
    for (const k of Object.keys(s.qt)) { const q = obj(s.qt[k]); s.qt[k] = { s: Number(q.s) || 0, p: toArray(q.p), e: q.e != null ? Number(q.e) : null }; }
    s.winner = typeof s.winner === 'string' ? s.winner : '';
    s.winnerName = typeof s.winnerName === 'string' ? s.winnerName : '';
    s.pausedByBuzz = !!s.pausedByBuzz;
    return s;
  }

  /** Thời gian còn lại (ms) theo đồng hồ máy chủ. */
  function remaining(state, serverNow) {
    if (!state || state.phase !== 'question') return 0;
    const t = state.timer;
    return t.paused ? t.rem : Math.max(0, t.deadline - serverNow);
  }

  /** Đáp án của người chơi u ở câu i có đúng không (có xét quản trò chấm lại). */
  function isCorrect(layout, state, i, u, text) {
    const o = state.ov && state.ov[i] && state.ov[i][u];
    if (o === true || o === false) return o;
    return typeof text === 'string' && layout.accepted[i].includes(norm(text));
  }

  /** Điểm của một đáp án đúng = số giây còn lại trên đồng hồ lúc trả lời (làm tròn lên như đồng hồ hiển thị). */
  function pointsFor(ms, durationMs) {
    const max = Math.round(durationMs / 1000);
    return Math.max(0, Math.min(max, Math.ceil((durationMs - ms) / 1000)));
  }

  /** Danh sách trả lời hợp lệ của câu i: [{u, a, ms, ok, pts}] sắp theo thời gian. */
  function answersFor(layout, state, answers, i, graceMs, durationMs) {
    const qt = state.qt[i];
    const m = answers && answers[i];
    if (!qt || !m) return [];
    const out = [];
    for (const u of Object.keys(m)) {
      const r = m[u];
      if (!r || typeof r.a !== 'string') continue;
      const t = Number(r.t);
      if (!isFinite(t)) continue;
      if (qt.e != null && t > qt.e + graceMs) continue; // nộp sau khi hết giờ
      const ms = elapsed(qt, t), ok = isCorrect(layout, state, i, u, r.a);
      out.push({ u, a: r.a.slice(0, 60), ms, ok, pts: ok ? pointsFor(ms, durationMs) : 0 });
    }
    return out.sort((a, b) => a.ms - b.ms);
  }

  /** Bảng điểm: {pts: {uid: điểm}, fast: {i: {u, ms, n}}} - không tính câu đang hỏi. */
  function scoreboard(layout, state, answers, cfg) {
    const pts = {}, fast = {};
    for (const i of state.opened) {
      if (state.phase === 'question' && i === state.cur) continue;
      const ok = answersFor(layout, state, answers, i, cfg.graceMs, cfg.durationMs).filter(x => x.ok);
      ok.forEach(x => { pts[x.u] = (pts[x.u] || 0) + x.pts; });
      if (ok[0]) fast[i] = { u: ok[0].u, ms: ok[0].ms, n: ok.length, pts: ok[0].pts };
    }
    return { pts, fast };
  }

  /** Người đang xin giải hàng dọc (chỉ 1 người một lúc), hoặc null.
   *  buzz = {u: uid, t: giờ máy chủ} — máy chủ chỉ cho người bấm ĐẦU TIÊN ghi vào. */
  function currentBuzz(state, buzz) {
    if (!state || !buzz || typeof buzz.u !== 'string' || !buzz.u) return null;
    if (state.phase === 'ended' || state.winner || state.elim[buzz.u]) return null;
    return buzz.u;
  }

  const api = { norm, pointsFor, buildLayout, pausedBefore, elapsed, toArray, freshState, cleanState, remaining, isCorrect, answersFor, scoreboard, currentBuzz };
  root.GameLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
