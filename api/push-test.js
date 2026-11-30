/* 앱의 "테스트 알림" 버튼: 로그인한 본인 기기에만 보냄 */
const { init, sendTo } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  try {
    const admin = init();
    const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!tok) return res.status(401).json({ ok: false, error: '로그인 필요' });
    const { uid } = await admin.auth().verifyIdToken(tok);
    const r = await sendTo(admin.firestore(), t => t.uid === uid, () => ({
      title: '코엘사FS 알림 테스트', body: '알림이 잘 와요! 투표·경기 알림을 이렇게 받게 돼요.', tag: 'test',
    }));
    res.json({ ok: true, ...r, error: r.sent ? undefined : '등록된 기기 없음' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: /FIREBASE_SERVICE_ACCOUNT/.test(e.message) ? '서버 설정 필요' : '서버 오류' });
  }
};
