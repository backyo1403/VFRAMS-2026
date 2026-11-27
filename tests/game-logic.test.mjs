import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, DATA } from './load.mjs';

// Đối tượng tạo trong vm có prototype khác realm → so sánh theo giá trị JSON
const J = x => JSON.parse(JSON.stringify(x));
const same = (a, b) => assert.deepEqual(J(a), J(b));

const LY = G.buildLayout(DATA.questions);
const CFG = { graceMs: DATA.graceMs, durationMs: DATA.durationMs };

test('norm bỏ dấu, Đ→D, khoảng trắng', () => {
  assert.equal(G.norm('Vé điện tử'), 'VEDIENTU');
  assert.equal(G.norm('  suất ăn đặc biệt '), 'SUATANDACBIET');
  assert.equal(G.norm('Mười một'), 'MUOIMOT');
});

test('các chữ hàng dọc ghép thành từ khóa', () => {
  const kw = LY.keyLetters.join('');
  assert.equal(G.norm(kw), G.norm(DATA.keyword));
  assert.equal(kw, 'VẠNDẶMĐONTET');
});

test('bố cục: cột từ khóa thẳng hàng, không tràn', () => {
  DATA.questions.forEach((q, i) => {
    assert.equal(LY.start[i] + q.k - 1, LY.offset);
    assert.ok(LY.start[i] >= 0 && LY.start[i] + LY.letters[i].length <= LY.cols);
  });
});

test('mỗi đáp án và cách viết khác đều được chấp nhận', () => {
  const s = G.freshState(0);
  DATA.questions.forEach((q, i) => {
    assert.ok(G.isCorrect(LY, s, i, 'u', q.a.toLowerCase()), q.a);
    (q.alt || []).forEach(a => assert.ok(G.isCorrect(LY, s, i, 'u', a), a));
  });
  assert.equal(G.isCorrect(LY, s, 11, 'u', '11 tiếng'), true);
  assert.equal(G.isCorrect(LY, s, 0, 'u', 've giay'), false);
});

test('quản trò chấm lại ghi đè kết quả tự động', () => {
  const s = G.freshState(0); s.ov = { 0: { u1: true, u2: false } };
  assert.equal(G.isCorrect(LY, s, 0, 'u1', 've dien tu sai'), true);
  assert.equal(G.isCorrect(LY, s, 0, 'u2', 'VÉ ĐIỆN TỬ'), false);
});

test('thời gian trả lời trừ khoảng tạm dừng', () => {
  const qt = { s: 1000, p: [[3000, 8000], [10000, null]], e: null };
  assert.equal(G.elapsed(qt, 2500), 1500);
  assert.equal(G.elapsed(qt, 9000), 3000);   // 8000 - 5000 tạm dừng
  assert.equal(G.elapsed(qt, 12000), 4000);  // đang tạm dừng từ 10000
});

test('toArray xử lý mảng kiểu Firebase', () => {
  same(G.toArray({ 1: 'b', 0: 'a' }), ['a', 'b']);
  same(G.toArray(undefined), []);
});

test('bảng điểm: đúng = số giây còn lại, bỏ câu đang hỏi và câu nộp muộn', () => {
  const s = G.freshState(0);
  s.opened = [0, 1]; s.phase = 'question'; s.cur = 1;
  s.qt = { 0: { s: 0, p: [], e: 60000 }, 1: { s: 70000, p: [], e: null } };
  const answers = {
    0: { a: { a: 've dien tu', t: 5000 }, b: { a: 'VÉ ĐIỆN TỬ', t: 3000 }, c: { a: 'sai', t: 1000 }, d: { a: 've dien tu', t: 62000 } },
    1: { a: { a: 'nang hang', t: 71000 } }
  };
  const sb = G.scoreboard(LY, s, answers, CFG);
  same(sb.pts, { b: 57, a: 55 });   // trả lời sau 3 giây → 57 điểm; sau 5 giây → 55
  same(sb.fast[0], { u: 'b', ms: 3000, n: 2, pts: 57 });
  assert.equal(sb.fast[1], undefined);
});

test('xin giải hàng dọc: chỉ một người, bỏ qua khi đã có người giải / bị loại / kết thúc', () => {
  const s = G.freshState(0); s.phase = 'question';
  assert.equal(G.currentBuzz(s, null), null);
  assert.equal(G.currentBuzz(s, { u: 'a', t: 5 }), 'a');
  s.elim = { a: true }; assert.equal(G.currentBuzz(s, { u: 'a', t: 5 }), null);
  s.elim = {}; s.winner = 'b'; assert.equal(G.currentBuzz(s, { u: 'a', t: 5 }), null);
  s.winner = ''; s.phase = 'ended'; assert.equal(G.currentBuzz(s, { u: 'a', t: 5 }), null);
});

test('đồng hồ: chạy và tạm dừng', () => {
  const s = G.freshState(0); s.phase = 'question';
  s.timer = { seq: 1, rem: 60000, paused: false, deadline: 100000 };
  assert.equal(G.remaining(s, 40000), 60000);
  assert.equal(G.remaining(s, 130000), 0);
  s.timer = { seq: 2, rem: 12345, paused: true, deadline: 0 };
  assert.equal(G.remaining(s, 999999), 12345);
});

test('cleanState chịu được dữ liệu hỏng', () => {
  const s = G.cleanState({ phase: 'hack', cur: 99, opened: { 0: 3, 1: 'x' }, timer: 'bad', elim: 'x' }, 12);
  assert.equal(s.phase, 'lobby'); assert.equal(s.cur, null); same(s.opened, [3]);
  assert.equal(s.timer.seq, 0); same(s.elim, {});
  assert.equal(G.cleanState(null, 12), null);
});

test('cleanState: qt/ov bị Firebase trả về dạng mảng', () => {
  const s = G.cleanState({ phase: 'reveal', opened: [0], qt: [{ s: 5, p: [[7]], e: 9 }], ov: [{ u1: true }] }, 12);
  same(s.qt[0], { s: 5, p: [[7]], e: 9 });
  assert.equal(s.ov[0].u1, true);
  assert.equal(G.elapsed(s.qt[0], 10), 2); // 10 - 5 - (10 - 7) đang tạm dừng
});

test('điểm = số giây còn lại, trong khoảng 0–60', () => {
  assert.equal(G.pointsFor(0, 60000), 60);
  assert.equal(G.pointsFor(400, 60000), 60);    // đồng hồ còn hiện 60
  assert.equal(G.pointsFor(3400, 60000), 57);   // còn 56,6 giây → đồng hồ hiện 57
  assert.equal(G.pointsFor(59999, 60000), 1);
  assert.equal(G.pointsFor(60000, 60000), 0);
  assert.equal(G.pointsFor(61200, 60000), 0);   // nộp trong khoảng trễ mạng
});
