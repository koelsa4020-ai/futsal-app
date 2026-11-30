/* 5분마다 외부 크론(cron-job.org)이 부르는 주소: /api/cron?key=CRON_SECRET
   1) 매일 12:30 이후 첫 호출(13:30 전까지): 다가오는 7일 안 경기 중 투표 안 한 사람에게 알림
   2) 경기 시작 30분 전: 참석 투표한 사람과 팀에 들어간 사람에게 알림 */
const { init, kstNow, addDays, fmtDate, claim, sendTo } = require('./_lib');

const VOTE_AT = 12 * 60 + 30;   // 12:30
const VOTE_WINDOW = 60;         // 이 시간 안에 못 보내면 그날은 건너뜀
const MATCH_LEAD = 30;          // 경기 몇 분 전
const MATCH_LATE = 10;          // 시작 후 이 시간까지는 늦게라도 보냄

module.exports = async (req, res) => {
  const key = (req.query && req.query.key) || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!process.env.CRON_SECRET || key !== process.env.CRON_SECRET) return res.status(401).json({ ok: false });
  try {
    const admin = init();
    const db = admin.firestore();
    const { date, min } = kstNow();
    const out = { ok: true, date, min, vote: null, match: [] };

    const FP = admin.firestore.FieldPath.documentId();
    const wsnap = await db.collection('weeks').where(FP, '>=', date).where(FP, '<=', addDays(date, 7)).get();
    const weeks = wsnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.id.localeCompare(b.id));
    if (!weeks.length) return res.json(out);

    const loadVotes = async ids => {
      const v = {};
      const snap = await db.collection('votes').where('week', 'in', ids.slice(0, 30)).get();
      snap.forEach(d => { const x = d.data(); if (x.status) v[x.week + '__' + x.pid] = x.status; });
      return v;
    };

    /* 1) 미투표 알림 */
    if (min >= VOTE_AT && min < VOTE_AT + VOTE_WINDOW && await claim(db, 'vote_' + date)) {
      const votes = await loadVotes(weeks.map(w => w.id));
      out.vote = await sendTo(db, t => !!t.pid, t => {
        const miss = weeks.filter(w => !votes[w.id + '__' + t.pid]);
        if (!miss.length) return null;
        const first = fmtDate(miss[0].id) + (miss[0].id === date ? ' 오늘' : '');
        return {
          title: '참석 투표 부탁해요',
          body: first + ' 경기' + (miss.length > 1 ? ' 외 ' + (miss.length - 1) + '개' : '') + ' 참석 투표가 아직이에요.',
          tag: 'vote-' + date, ttl: 3 * 3600,
        };
      });
    }

    /* 2) 경기 30분 전 알림 */
    for (const w of weeks.filter(w => w.id === date && /^\d{1,2}:\d{2}$/.test(w.time || ''))) {
      const [h, m] = w.time.split(':').map(Number);
      const t = h * 60 + m;
      if (min < t - MATCH_LEAD || min > t + MATCH_LATE) continue;
      if (!await claim(db, 'match_' + w.id + '_' + w.time)) continue;
      const votes = await loadVotes([w.id]);
      const inTeam = new Set((w.teams || []).flatMap(x => x.members || []));
      const go = pid => votes[w.id + '__' + pid] === 'yes' || inTeam.has(pid);
      const left = t - min;
      const r = await sendTo(db, x => !!x.pid && go(x.pid) && votes[w.id + '__' + x.pid] !== 'no', () => ({
        title: left > 0 ? '곧 경기 시작이에요' : '경기 시작했어요',
        body: '오늘 ' + w.time + ' 경기' + (left > 0 ? ' ' + left + '분 전이에요. 늦지 않게 와 주세요!' : '가 시작했어요.'),
        tag: 'match-' + w.id, ttl: 3600,
      }));
      out.match.push({ week: w.id, ...r });
    }
    res.json(out);
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: String(e.message || e) });
  }
};
