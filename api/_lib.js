/* 서버 공용: Firebase 관리자 연결과 푸시 보내기 */
const admin = require('firebase-admin');

function init() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT 환경 변수가 없어요');
    admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
  }
  return admin;
}

/* 한국 시간 기준 오늘 날짜(YYYY-MM-DD)와 자정부터 지난 분 */
function kstNow() {
  const d = new Date(Date.now() + 9 * 3600e3);
  return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function fmtDate(id) {
  const d = new Date(id + 'T00:00:00Z');
  return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '(' + '일월화수목금토'[d.getUTCDay()] + ')';
}

/* 같은 알림을 두 번 보내지 않도록 기록을 먼저 남김. 이미 있으면 false */
async function claim(db, id, extra) {
  try { await db.collection('notifyLog').doc(id).create({ at: Date.now(), ...(extra || {}) }); return true; }
  catch (e) { if (e.code === 6 || /already exists/i.test(e.message)) return false; throw e; }
}

/* msgs: [{pid, title, body, tag}] 또는 filter로 고른 토큰에 보냄 */
async function sendTo(db, pickToken, msgOf) {
  const snap = await db.collection('pushTokens').get();
  const jobs = [];
  snap.forEach(doc => {
    const t = doc.data();
    if (!pickToken(t)) return;
    const m = msgOf(t);
    if (!m) return;
    jobs.push({ token: doc.id, m });
  });
  const messaging = init().messaging();
  let sent = 0;
  const bad = [];
  await Promise.all(jobs.map(async ({ token, m }) => {
    try {
      await messaging.send({
        token,
        data: { title: m.title, body: m.body, tag: m.tag || '', url: m.url || '/' },
        webpush: { headers: { Urgency: 'high', TTL: String(m.ttl || 3600) } },
      });
      sent++;
    } catch (e) {
      const c = e.errorInfo?.code || e.code || '';
      if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(c)) bad.push(token);
    }
  }));
  await Promise.all(bad.map(t => db.collection('pushTokens').doc(t).delete().catch(() => {})));
  return { sent, removed: bad.length, targets: jobs.length };
}

module.exports = { init, kstNow, addDays, fmtDate, claim, sendTo };
