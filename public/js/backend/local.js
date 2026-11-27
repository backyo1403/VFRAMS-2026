/* Backend THỬ NGHIỆM: không cần Firebase. Dữ liệu nằm trong localStorage của trình duyệt,
 * các tab / khung cùng trình duyệt thấy nhau qua sự kiện "storage".
 * Mô phỏng đúng các luật của database.rules.json (ghi 1 lần, chỉ khi câu đang mở...).
 * Mã quản trò thử: VNA2026 (đổi bằng ?pin=...).
 */
(function (root) {
  'use strict';
  const P = 'vna-test:';
  function createLocalBackend() {
    const qs = new URLSearchParams(location.search);
    let uid = qs.get('u');
    if (!uid) {
      try { uid = sessionStorage.getItem(P + 'uid'); } catch (e) { /* ignore */ }
      if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 9); try { sessionStorage.setItem(P + 'uid', uid); } catch (e) { /* ignore */ } }
    }
    const PIN = qs.get('pin') || 'VNA2026';
    const get = k => { try { const v = localStorage.getItem(P + k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
    const put = (k, v) => { if (v == null) localStorage.removeItem(P + k); else localStorage.setItem(P + k, JSON.stringify(v)); fire(); };
    const scan = prefix => { const out = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(P + prefix)) out[k.slice((P + prefix).length)] = JSON.parse(localStorage.getItem(k)); } return out; };
    const listeners = new Set();
    let pending = false;
    function fire() { if (pending) return; pending = true; setTimeout(() => { pending = false; listeners.forEach(f => f()); }, 0); }
    addEventListener('storage', e => { if (!e.key || e.key.startsWith(P)) fire(); });
    const watch = read => cb => { const f = () => cb(read()); listeners.add(f); setTimeout(f, 0); return () => listeners.delete(f); };
    const deny = () => Promise.reject(new Error('PERMISSION_DENIED'));
    const isAdmin = () => get('adm:' + uid) === PIN;
    const be = {
      kind: 'local',
      uid,
      async init() {},
      serverNow: () => Date.now(),
      onConnection(cb) { setTimeout(() => cb(true), 0); },
      watchState: watch(() => get('state')),
      watchPlayers: watch(() => scan('p:')),
      watchAnswers(gid, cb) {
        return watch(() => { const raw = scan('a:' + gid + ':'), out = {}; for (const k of Object.keys(raw)) { const [q, u] = k.split(':'); (out[q] = out[q] || {})[u] = raw[k]; } return out; })(cb);
      },
      watchBuzz(gid, cb) { return watch(() => get('b:' + gid))(cb); },
      async isAdmin() { return isAdmin(); },
      async adminLogin(pin) { if (String(pin) !== PIN) return false; put('adm:' + uid, PIN); return true; },
      async setState(s) { if (!isAdmin()) return deny(); put('state', JSON.parse(JSON.stringify(s))); },
      async clearRound(gid) {
        if (!isAdmin()) return deny();
        Object.keys(scan('a:' + gid + ':')).forEach(k => localStorage.removeItem(P + 'a:' + gid + ':' + k));
        localStorage.removeItem(P + 'b:' + gid);
        fire();
      },
      async setMe(gid, name) {
        name = String(name || '');
        if (!name || name.length > 24) return deny();
        put('p:' + uid, { gid, name, t: Date.now() });
      },
      async answer(gid, q, a) {
        const s = get('state');
        if (!s || s.gid !== gid || s.phase !== 'question' || s.curKey !== String(q) || (s.elim && s.elim[uid])) return deny();
        if (typeof a !== 'string' || a.length > 60 || get('a:' + gid + ':' + q + ':' + uid)) return deny();
        put('a:' + gid + ':' + q + ':' + uid, { a, t: Date.now() });
      },
      async buzz(gid) {
        const s = get('state');
        if (!s || s.gid !== gid || !(s.phase === 'reveal' || (s.phase === 'lobby' && s.qn > 0)) || (s.elim && s.elim[uid]) || s.winner || get('b:' + gid)) return deny();
        put('b:' + gid, { u: uid, t: Date.now() });
      },
      async clearPlayers() { if (!isAdmin()) return deny(); Object.keys(scan('p:')).forEach(k => localStorage.removeItem(P + 'p:' + k)); fire(); },
      async clearBuzz(gid) { if (!isAdmin()) return deny(); put('b:' + gid, null); },
      /** Chỉ có ở chế độ thử: xoá toàn bộ dữ liệu thử. */
      resetAll() { Object.keys(localStorage).filter(k => k.startsWith(P)).forEach(k => localStorage.removeItem(k)); fire(); }
    };
    return be;
  }
  root.createLocalBackend = createLocalBackend;
})(window);
