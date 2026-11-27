/* Backend thật: Firebase Realtime Database + Anonymous Auth (SDK compat, nạp từ CDN trong index.html).
 * Cấu trúc dữ liệu:
 *   game/state                  trạng thái ván chơi (chỉ quản trò ghi)
 *   players/{uid}               {gid, name, t}            người chơi tự ghi
 *   answers/{gid}/{q}/{uid}     {a, t: giờ máy chủ}       ghi 1 lần, chỉ khi câu q đang mở
 *   buzz/{gid}                  {u, t: giờ máy chủ}       chỉ người bấm ĐẦU TIÊN ghi được; quản trò xoá sau khi chấm
 *   adminSessions/{uid}         mã PIN (rules so với config/adminPin)
 *   config/adminPin             đặt tay trong Firebase Console, không ai đọc được
 */
(function (root) {
  'use strict';
  function createFirebaseBackend(config) {
    const fb = root.firebase;
    if (!fb || !config || !config.databaseURL) return null;
    const app = fb.apps.length ? fb.app() : fb.initializeApp(config);
    const db = app.database();
    const auth = app.auth();
    const TS = fb.database.ServerValue.TIMESTAMP;
    let offset = 0;
    const be = {
      kind: 'firebase',
      uid: null,
      async init() {
        const cred = auth.currentUser ? { user: auth.currentUser } : await auth.signInAnonymously();
        be.uid = cred.user.uid;
        db.ref('.info/serverTimeOffset').on('value', s => { offset = Number(s.val()) || 0; });
      },
      serverNow: () => Date.now() + offset,
      onConnection(cb) { db.ref('.info/connected').on('value', s => cb(!!s.val())); },
      watchState(cb) { const r = db.ref('game/state'); const f = s => cb(s.val()); r.on('value', f); return () => r.off('value', f); },
      watchPlayers(cb) { const r = db.ref('players'); const f = s => cb(s.val() || {}); r.on('value', f); return () => r.off('value', f); },
      watchAnswers(gid, cb) { const r = db.ref('answers/' + gid); const f = s => cb(s.val() || {}); r.on('value', f); return () => r.off('value', f); },
      watchBuzz(gid, cb) { const r = db.ref('buzz/' + gid); const f = s => cb(s.val() || null); r.on('value', f); return () => r.off('value', f); },
      async isAdmin() { try { return (await db.ref('adminSessions/' + be.uid).get()).exists(); } catch (e) { return false; } },
      async adminLogin(pin) { try { await db.ref('adminSessions/' + be.uid).set(String(pin)); return true; } catch (e) { return false; } },
      setState: s => db.ref('game/state').set(s),
      clearRound: gid => db.ref().update({ ['answers/' + gid]: null, ['buzz/' + gid]: null }),
      setMe: (gid, name) => db.ref('players/' + be.uid).set({ gid, name, t: TS }),
      answer: (gid, q, a) => db.ref('answers/' + gid + '/' + q + '/' + be.uid).set({ a, t: TS }),
      buzz: gid => db.ref('buzz/' + gid).set({ u: be.uid, t: TS }),
      clearBuzz: gid => db.ref('buzz/' + gid).remove(),
      clearPlayers: () => db.ref('players').remove()
    };
    return be;
  }
  root.createFirebaseBackend = createFirebaseBackend;
})(window);
