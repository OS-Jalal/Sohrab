// The demo's stand-in for the server: made-up chats, kept in this tab only.
'use strict';
(() => {
  const CHATS = [
    { id: -1001, title: 'بازار لپ‌تاپ و قطعات' }, { id: -1002, title: 'آگهی کار برنامه‌نویسی' }, { id: -1003, title: 'اطلاعیه‌های دانشکده' },
    { id: -1004, title: 'روبوکاپ دانش‌آموزی' }, { id: -1005, title: 'Python Weekly' }, { id: -1006, title: 'خرید و فروش محله' },
  ];
  const BLANK = { enabled: true, chats: [], senders: [], any: [], all: [], none: [], languages: [], kinds: [], price_min: null, price_max: null, deliver: 'now' };
  let rules = [
    { ...BLANK, id: 1, name: 'لپ‌تاپ زیر ۳۰ میلیون', bead: 0, any: ['لپ تاپ', 'لپتاپ', 'thinkpad', 'مک بوک'], none: ['خریدارم', 'فروخته شد'], price_max: 30000000 },
    { ...BLANK, id: 2, name: 'دورکاری React', bead: 1, any: ['دورکاری', 'دورکار', 'remote'], all: ['react'] },
    { ...BLANK, id: 3, name: 'امتحان و کلاس', bead: 2, chats: [-1003], any: ['امتحان*', 'کلاس*', 'مهلت'] },
    { ...BLANK, id: 4, name: 'فایل‌های روبوکاپ', bead: 3, chats: [-1004], kinds: ['document', 'link'], deliver: 'digest' },
  ];
  const settings = { quiet_from: '23:00', quiet_to: '07:30', digest_at: '21:00', keep_days: 90, paused_until: 0 };
  // chat, sender, text, kind, reply
  const FEED = [
    [0, 'فروشگاه نمونه', 'لپ‌تاپ ThinkPad T480 تمیز، رم ۱۶، قیمت ۲۴ میلیون و ۵۰۰ هزار تومان'],
    [5, 'همسایه‌ی ۱', 'کسی نردبان اضافه داره امانت بده؟'],
    [1, 'شرکت نمونه', 'استخدام توسعه‌دهنده‌ی React با امکان دورکاری، حقوق ۶۰ تا ۸۰ میلیون'],
    [2, null, 'مهلت حذف و اضافه تا چهارشنبه ساعت ۱۴ است.'],
    [0, 'کاربر ۲', 'لپ تاپ گیمینگ خریدارم تا ۲۵ میلیون'],
    [4, null, 'What is new in the latest Python release, and how to try it safely'],
    [3, 'مربی تیم', 'نقشه‌ی زمین و قوانین امسال', 'document'],
    [5, 'همسایه‌ی ۴', 'میز تحریر چوبی، ۳ میلیون تومان'],
    [0, 'کاربر ۷', 'مك بوك ایر M1 در حد نو ۴۲ میلیون'],
    [1, 'استارتاپ نمونه', 'We are hiring: remote React developer, part time is fine'],
    [2, null, 'کلاس‌های روز شنبه به صورت آنلاین برگزار می‌شود.'],
    [3, 'شاگرد ۳', 'کنترلر دروازه‌بان ما توی Webots خوب جواب داد، کسی زاویه‌ی توپ رو فیلتر کرده؟'],
    [0, 'کاربر ۹', 'لپتاپ ایسوس دانشجویی، ۱۸٬۰۰۰٬۰۰۰ تومن، باتری تازه عوض شده', 'photo'],
    [5, 'همسایه‌ی ۲', 'آسانسور از ساعت ۱۰ تا ۱۲ سرویس می‌شود.'],
    [1, 'آژانس نمونه', 'گرافیست حضوری، تهران، حقوق توافقی'],
    [2, null, 'برنامه‌ی امتحانات پایان‌ترم روی سایت قرار گرفت.'],
    [0, 'کاربر ۲', 'همون T480 هنوز هست؟', 'text', 'لپ‌تاپ ThinkPad T480 تمیز، رم ۱۶'],
    [3, 'مربی تیم', 'لینک شبیه‌ساز رسمی: github.com/robocup-junior/rcj-soccersim', 'text'],
    [4, null, 'A short guide to typing with dataclasses'],
    [0, 'فروشگاه نمونه', 'لپ تاپ لنوو نسل ۱۱، ۲۹ میلیون، با گارانتی'],
  ];
  const recent = [];
  let hits = [];
  let seen = 0;
  let nextHit = 1;
  let nextRule = 5;
  let changes = 0;

  function arrive(date) {
    const [chat, sender, text, kind = 'text', reply] = FEED[seen % FEED.length];
    seen++;
    const message = { id: seen, chat_id: CHATS[chat].id, chat: CHATS[chat].title, sender, sender_id: null, sender_username: null, text, kind, reply, date, has_link: /\w\.(com|org)\//.test(text), link: null };
    recent.push(message);
    if (recent.length > 200) recent.shift();
    const found = rules.filter((r) => Match.matches(r, message));
    if (found.length) hits.unshift({ hit: nextHit++, ...message, rules: found.map(({ id, name, bead }) => ({ id, name, bead })) });
  }
  const now = () => Math.floor(Date.now() / 1000);
  for (let i = 14; i > 0; i--) arrive(now() - i * 400);
  setInterval(() => { if (!document.hidden) arrive(now()); }, 5000);

  const fail = (code) => { throw new Error(code); };
  function clean(rule) { // the checks a visitor can run into; the real ones are in match.py
    if (!rule.name.trim()) fail('name');
    if (rule.price_min !== null && rule.price_max !== null && rule.price_min > rule.price_max) fail('price');
    if (rule.senders.length && !rule.chats.length) fail('senders_need_chat');
    if (![rule.chats, rule.any, rule.all, rule.languages, rule.kinds].some((v) => v.length) && rule.price_min === null && rule.price_max === null) fail('matches_everything');
    return structuredClone(rule);
  }
  const line = (cells) => cells.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',');

  window.sohrabDemo = async (method, path, body) => {
    const url = new URL(path, 'http://demo');
    const id = Number(url.pathname.split('/')[3]);
    const version = `${changes}.${seen}`;
    if (method !== 'GET') changes++;
    if (url.pathname === '/api/state') {
      if (url.searchParams.get('version') === version) return { version };
      const counts = {};
      hits.forEach((h) => h.rules.forEach((r) => { counts[r.id] = (counts[r.id] || 0) + 1; }));
      return structuredClone({ version, rules, counts, settings, recent, seen, waiting: 0, chats: CHATS, alerts: 'bot' });
    }
    if (url.pathname.startsWith('/api/rules')) {
      if (method === 'POST') { rules.push({ ...clean(body), id: nextRule }); return { id: nextRule++ }; }
      if (method === 'DELETE') { rules = rules.filter((r) => r.id !== id); return { deleted: true }; }
      if (!rules.some((r) => r.id === id)) fail('gone');
      const fresh = clean(body);
      rules = rules.map((r) => (r.id === id ? { ...fresh, id } : r));
      return { id };
    }
    if (url.pathname === '/api/settings') return Object.assign(settings, body);
    if (method === 'DELETE') { hits = []; return {}; }
    if (url.pathname === '/api/export.json') return new Blob([JSON.stringify(hits, null, 1)]);
    if (url.pathname === '/api/export.csv') {
      return new Blob(['\ufeff', ['chat,sender,text', ...hits.map((h) => line([h.chat, h.sender, h.text]))].join('\r\n')]);
    }
    const words = Match.normalize(url.searchParams.get('q') || '').split(' ').filter(Boolean);
    const rule = url.searchParams.get('rule');
    const before = Number(url.searchParams.get('before') || Infinity);
    return structuredClone(hits.filter((h) => h.hit < before && (!rule || h.rules.some((r) => r.id === Number(rule)))
      && words.every((w) => Match.normalize(`${h.text} ${h.chat}`).includes(w))).slice(0, 50));
  };
})();
