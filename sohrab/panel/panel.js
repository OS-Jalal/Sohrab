'use strict';
(() => {
  const LANGUAGES = { fa: 'فارسی', en: 'انگلیسی', ar: 'عربی', fr: 'فرانسوی', de: 'آلمانی', es: 'اسپانیایی', it: 'ایتالیایی', ru: 'روسی', zh: 'چینی', ja: 'ژاپنی', ko: 'کره‌ای' };
  const KINDS = { text: 'متن', photo: 'عکس', video: 'ویدیو', voice: 'ویس', audio: 'موسیقی', document: 'فایل', gif: 'گیف', sticker: 'استیکر', poll: 'نظرسنجی', link: 'لینک‌دار' };
  const CHECKS = { chats: 'گروه یا کانال', senders: 'فرستنده', any: 'یکی از کلمه‌ها', all: 'همه‌ی کلمه‌های لازم', none: 'نبودن کلمه‌های ناخواسته', languages: 'زبان', kinds: 'نوع پیام', price: 'قیمت' };
  const ERRORS = {
    name: 'برای قانون یک نام بنویسید (تا ۶۰ حرف).',
    matches_everything: 'این قانون همه‌ی پیام‌ها را پیدا می‌کند. یک کلمه، گروه، زبان، نوع پیام یا قیمت اضافه کنید.',
    senders_need_chat: 'برای شرط فرستنده، اول گروهش را انتخاب کنید.',
    price: 'قیمت را درست بنویسید؛ مثلاً «۲۰ میلیون». کمترین نباید از بیشترین بزرگ‌تر باشد.',
    too_many_words: 'حداکثر ۵۰ کلمه و هر کدام تا ۱۰۰ حرف.',
    gone: 'این قانون قبلاً حذف شده است.',
    time: 'ساعت را کامل بنویسید؛ مثلاً ۲۳:۰۰.',
    offline: 'پنل به سهراب وصل نیست. مطمئن شوید «sohrab run» در حال اجراست.',
  };
  const BLANK = { name: '', enabled: true, bead: 0, chats: [], senders: [], any: [], all: [], none: [], languages: [], kinds: [], price_min: null, price_max: null, deliver: 'now' };

  const fa = (n) => n.toLocaleString('fa-IR');
  const when = (seconds) => new Date(seconds * 1000).toLocaleString('fa-IR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const app = document.getElementById('app');

  function h(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key in node && key !== 'list' && typeof value !== 'string') node[key] = value;
      else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }
  function bead(index, title) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', `bead b${index}`);
    if (title) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', title); } else svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#bead-${index}`);
    svg.append(use);
    return svg;
  }

  // talking to the server
  const STORE = 'sohrab-key';
  if (location.hash.length > 10) {
    sessionStorage.setItem(STORE, location.hash.slice(1));
    history.replaceState(null, '', location.pathname);
  }
  async function request(method, path, body) {
    if (window.sohrabDemo) return window.sohrabDemo(method, path, body);
    let response;
    try {
      response = await fetch(path, {
        method, headers: { 'X-Sohrab-Key': sessionStorage.getItem(STORE) || '' }, body: body && JSON.stringify(body),
      });
    } catch { throw new Error('offline'); }
    if (path.startsWith('/api/export') && response.ok) return response.blob();
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'offline');
    return data;
  }

  let noteTimer;
  function note(text) {
    const box = document.getElementById('note');
    box.textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { box.textContent = ''; }, 5000);
  }
  const attempt = (work) => async (event) => {
    event?.preventDefault?.();
    try { await work(event); } catch (error) {
      if (error.message === 'key') lock(); else note(ERRORS[error.message] || 'انجام نشد. دوباره امتحان کنید.');
    }
  };

  let state = null;
  let view = 'found'; // found, live, settings or edit
  let picked = null; // the rule whose messages are shown
  let query = '';
  let hits = [];
  let more = false;
  const shown = new Set();
  let refreshTrial = () => {};

  const rail = h('aside', { class: 'rail' });
  const main = h('main');
  const ruleOf = (id) => state.rules.find((r) => r.id === id);

  function drawRail() {
    const scroll = rail.querySelector('.strand')?.scrollTop;
    const item = (rule, label, count) => {
      const current = view !== 'settings' && view !== 'live' && picked === (rule?.id ?? null);
      return h('li', null, h('button', {
        type: 'button', class: rule && !rule.enabled ? 'off' : null, 'aria-current': current ? 'true' : null, title: label,
        onclick: () => show('found', rule?.id ?? null),
      }, bead(rule.bead), h('span', null, label), h('small', null, rule.enabled ? fa(count) : 'خاموش')));
    };
    rail.replaceChildren(
      h('div', { class: 'top' }, h('h1', { class: 'brand' }, 'سهراب'),
        h('button', { type: 'button', class: 'primary', onclick: () => edit(null) }, 'قانون تازه')),
      window.sohrabDemo ? h('p', { class: 'demo' }, 'نسخه‌ی نمایشی: گروه‌ها، پیام‌ها و قیمت‌ها ساختگی‌اند و چیزی ذخیره نمی‌شود.') : '',
      h('div', { class: 'strand' }, h('ul', { 'aria-label': 'قانون‌ها' },
        state.rules.map((r) => item(r, r.name, state.counts[r.id] || 0)))),
    );
    if (scroll) rail.querySelector('.strand').scrollTop = scroll;
  }

  function marked(text, words) {
    const parts = [];
    let end = 0;
    for (const [a, b] of Match.spans(text, words)) {
      parts.push(text.slice(end, a), h('mark', null, text.slice(a, b)));
      end = b;
    }
    return [...parts, text.slice(end)];
  }
  function messageRow(message, rules, { fresh = false } = {}) {
    const words = rules.flatMap((r) => { const full = ruleOf(r.id) || r; return [...(full.any || []), ...(full.all || [])]; });
    return h('li', { class: `message${rules.length ? '' : ' missed'}${fresh ? ' arrived' : ''}` },
      h('div', { class: 'beads' }, rules.length ? rules.map((r) => bead(r.bead, r.name)) : h('span', { class: 'hole' })),
      h('div', null,
        h('p', { class: 'meta' }, h('b', null, message.chat), message.sender && h('span', null, message.sender), h('span', null, when(message.date)),
          message.kind !== 'text' && h('span', null, KINDS[message.kind])),
        message.reply && h('p', { class: 'reply', dir: 'auto' }, message.reply),
        message.text ? h('p', { class: 'text', dir: 'auto' }, marked(message.text, words))
          : h('p', { class: 'hint' }, message.protected ? 'این گروه اجازه‌ی کپی نمی‌دهد؛ متن را در تلگرام ببینید.' : 'بدون متن'),
        message.link && /^https:\/\/t\.me\//.test(message.link) && h('a', { href: message.link, target: '_blank', rel: 'noopener' }, 'دیدن در تلگرام')));
  }

  const hitPath = (before) => `/api/hits?${new URLSearchParams({ q: query, ...(picked !== null && { rule: picked }), ...(before && { before }) })}`;
  async function loadHits() {
    const wanted = hitPath();
    const found = await request('GET', wanted);
    if (wanted !== hitPath()) return;
    hits = found;
    more = found.length === 50;
  }
  function drawFound() {
    const list = main.querySelector('#hits');
    if (!list) return;
    const first = shown.size === 0;
    list.replaceChildren(...hits.map((m) => {
      const row = messageRow(m, m.rules, { fresh: !first && !shown.has(m.hit) });
      shown.add(m.hit);
      return row;
    }));
    main.querySelector('#more').hidden = !more;
    const empty = main.querySelector('#empty');
    empty.hidden = hits.length > 0;
    empty.replaceChildren(...(state.rules.length
      ? [h('p', null, query ? 'پیامی با این متن پیدا نشد.' : 'هنوز پیامی با این قانون پیدا نشده. وقتی برسد، همین‌جا می‌بینید.')]
      : [h('h3', null, 'اولین قانون را بسازید'),
        h('p', { class: 'hint' }, 'بگویید دنبال چه هستید؛ مثلاً «لپ‌تاپ زیر ۳۰ میلیون» یا «آگهی دورکاری React». سهراب بین پیام‌های گروه‌ها می‌گردد و فقط همان‌ها را خبر می‌دهد.'),
        h('button', { type: 'button', class: 'primary', onclick: () => edit(null) }, 'ساختن قانون')]));
  }
  function foundPage() {
    const rule = picked === null ? null : ruleOf(picked);
    let timer;
    return [
      h('div', { class: 'head' }, h('h2', null, rule ? rule.name : 'همه‌ی پیام‌های پیدا شده'),
        rule && h('button', { type: 'button', class: 'plain', onclick: attempt(async () => {
          const { id, ...data } = rule;
          await request('PUT', `/api/rules/${id}`, { ...data, enabled: !rule.enabled });
          note(rule.enabled ? 'قانون خاموش شد.' : 'قانون روشن شد.');
          await refresh(true);
        }) }, rule.enabled ? 'خاموش کردن' : 'روشن کردن'),
        rule && h('button', { type: 'button', class: 'plain', onclick: () => edit(rule) }, 'ویرایش'),
        h('input', { type: 'search', placeholder: 'جستجو در متن و نام گروه', 'aria-label': 'جستجو', value: query, oninput: (e) => {
          query = e.target.value;
          clearTimeout(timer);
          timer = setTimeout(attempt(async () => { shown.clear(); await loadHits(); drawFound(); }), 250);
        } })),
      h('ol', { id: 'hits' }),
      h('div', { id: 'empty', class: 'empty', hidden: true }),
      h('button', { type: 'button', id: 'more', class: 'plain', hidden: true, onclick: attempt(async () => {
        const older = await request('GET', hitPath(hits.at(-1).hit));
        hits.push(...older);
        more = older.length === 50;
        drawFound();
      }) }, 'پیام‌های قدیمی‌تر'),
    ];
  }

  const place = (m) => `${m.chat_id}/${m.id}`;
  function drawLive() {
    const list = main.querySelector('#live');
    if (!list) return;
    const first = shown.size === 0;
    const recent = state.recent.slice(-60).reverse();
    list.replaceChildren(...recent.map((m) => {
      const row = messageRow(m, state.rules.filter((r) => Match.matches(r, m)), { fresh: !first && !shown.has(place(m)) });
      shown.add(place(m));
      return row;
    }));
    main.querySelector('#seen').textContent = recent.length
      ? `${fa(state.seen)} پیام از زمان اجرا دیده شده.`
      : 'هنوز پیامی نرسیده. به محض این‌که در یکی از گروه‌ها کسی بنویسد، اینجا دیده می‌شود.';
  }
  const livePage = () => [
    h('div', { class: 'head' }, h('h2', null, 'جریان زنده')),
    h('p', { class: 'hint' }, 'همه‌ی پیام‌های تازه‌ی گروه‌ها. آن‌هایی که با یک قانون جور باشند مُهره می‌گیرند؛ بقیه ذخیره نمی‌شوند و با بستن برنامه پاک می‌شوند.'),
    h('p', { id: 'seen', class: 'hint' }),
    h('ol', { id: 'live' }),
  ];

  // the editor
  function tagField(id, label, help, values, changed, props = {}) {
    const box = h('div', { class: 'tags', onclick: () => input.focus() });
    const input = h('input', { id, type: 'text', autocomplete: 'off', 'aria-describedby': `${id}-help`, ...props });
    const add = () => {
      const fresh = input.value.split(/[,،\n]/).map((v) => v.trim().replace(/\s+/g, ' ')).filter((v) => v && !values.includes(v));
      input.value = '';
      if (fresh.length) { values.push(...fresh); draw(); changed(); }
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && input.value.trim()) { e.preventDefault(); add(); }
      if (e.key === 'Backspace' && !input.value && values.length) { values.pop(); draw(); changed(); input.focus(); }
    });
    input.addEventListener('input', () => { if (/[,،]/.test(input.value)) add(); });
    input.addEventListener('blur', add);
    function draw() {
      const focused = document.activeElement === input;
      box.replaceChildren(...values.map((v) => h('span', null, v, h('button', { type: 'button', 'aria-label': `حذف ${v}`, onclick: () => {
        values.splice(values.indexOf(v), 1); draw(); changed(); input.focus();
      } }, '×'))), input);
      if (focused) input.focus();
    }
    draw();
    return h('div', { class: 'field' }, h('label', { for: id }, label), box, h('small', { id: `${id}-help` }, help));
  }
  const choices = (name, options, type, isOn, toggle) => h('div', { class: 'choices' }, Object.entries(options).map(([value, label]) =>
    h('label', null, h('input', { type, name, value, checked: isOn(value), onchange: (e) => toggle(value, e.target.checked) }), label)));
  const amount = (text) => {
    if (!text.trim()) return null;
    const plain = Match.normalize(text).replace(/[, ]/g, '');
    if (/^\d{1,15}$/.test(plain)) return Number(plain);
    return Match.prices(text)[0] ?? NaN;
  };
  const amountText = (value) => {
    if (value === null) return '';
    if (value >= 1e9 && value % 1e8 === 0) return `${fa(value / 1e9)} میلیارد`;
    if (value >= 1e6 && value % 1e5 === 0) return `${fa(value / 1e6)} میلیون`;
    if (value >= 1e3 && value % 1e3 === 0) return `${fa(value / 1e3)} هزار`;
    return fa(value);
  };

  function edit(rule) {
    const used = state.rules.map((r) => r.bead);
    const free = [0, 1, 2, 3, 4, 5].find((b) => !used.includes(b)) ?? state.rules.length % 6;
    const draft = structuredClone(rule ? { ...BLANK, ...rule } : { ...BLANK, bead: free });
    delete draft.id;
    view = 'edit';
    picked = rule?.id ?? null;
    let sample = '';
    const trial = h('div');
    const sampleBox = h('div', { class: 'verdict' });
    const toggle = (list) => (value, on) => { if (on) list.push(value); else list.splice(list.indexOf(value), 1); changed(); };

    const senders = tagField('senders', 'فرستنده', 'نام کاربری یا شناسه‌ی عددی؛ مثلاً مدیر گروه. فقط داخل گروه‌های انتخاب شده بررسی می‌شود.', draft.senders, () => changed(), { dir: 'ltr' });
    function changed() {
      senders.hidden = !draft.chats.length && !draft.senders.length;
      const probe = { ...draft, enabled: true };
      const conditions = Object.keys(Match.check(probe, { text: '', kind: 'text' })).filter((k) => k !== 'none');
      const found = conditions.length ? state.recent.filter((m) => Match.matches(probe, m)).reverse() : [];
      trial.replaceChildren(
        h('p', { class: 'score' }, !state.recent.length ? 'هنوز پیامی برای امتحان نرسیده.'
          : conditions.length ? `${fa(found.length)} تا از ${fa(state.recent.length)} پیام اخیر` : 'یک شرط بنویسید تا نتیجه‌اش را ببینید.'),
        h('ol', null, found.slice(0, 5).map((m) => messageRow(m, [draft]))),
      );
      const result = Match.check(probe, { ...(state.recent[0] || {}), chat_id: draft.chats[0], sender_username: draft.senders[0], kind: draft.kinds[0] || 'text', has_link: true, text: sample });
      sampleBox.replaceChildren(...(sample.trim() ? Object.entries(result).filter(([k]) => !['chats', 'senders', 'kinds'].includes(k))
        .map(([key, ok]) => h('p', { class: ok ? 'yes' : 'no' }, `${ok ? '✓' : '✗'} ${CHECKS[key]}`)) : []));
    }
    refreshTrial = changed;

    const chatList = h('div', { class: 'chats' });
    const drawChats = (text = '') => {
      const wanted = Match.normalize(text);
      const known = state.chats.filter((c) => Match.normalize(c.title).includes(wanted));
      known.sort((a, b) => draft.chats.includes(b.id) - draft.chats.includes(a.id));
      chatList.replaceChildren(...known.slice(0, 100).map((c) => h('label', null, h('input', {
        type: 'checkbox', checked: draft.chats.includes(c.id), onchange: (e) => toggle(draft.chats)(c.id, e.target.checked),
      }), c.title)));
    };
    drawChats();
    const money = (key, label) => h('div', { class: 'field' }, h('label', { for: key }, label), h('input', {
      id: key, type: 'text', placeholder: '۲۰ میلیون', value: amountText(draft[key]),
      oninput: (e) => { draft[key] = amount(e.target.value); changed(); },
    }));

    const form = h('form', { novalidate: true, onsubmit: attempt(async () => {
      if (Number.isNaN(draft.price_min) || Number.isNaN(draft.price_max)) throw new Error('price');
      const saved = rule ? await request('PUT', `/api/rules/${rule.id}`, draft) : await request('POST', '/api/rules', draft);
      note(rule ? 'تغییرات ذخیره شد.' : 'قانون ساخته شد. از پیام بعدی کار می‌کند.');
      await refresh(true);
      show('found', saved.id);
    }) },
    h('div', { class: 'field' }, h('label', { for: 'name' }, 'نام'), h('input', { id: 'name', type: 'text', maxlength: '60', value: draft.name, placeholder: 'لپ‌تاپ دست دوم', oninput: (e) => { draft.name = e.target.value; } })),
    h('fieldset', { class: 'field' }, h('legend', null, 'مُهره'), h('div', { class: 'choices pick' }, [0, 1, 2, 3, 4, 5].map((i) =>
      h('label', null, h('input', { type: 'radio', name: 'bead', checked: draft.bead === i, 'aria-label': `مُهره‌ی ${fa(i + 1)}`, onchange: () => { draft.bead = i; changed(); } }), bead(i))))),
    tagField('any', 'یکی از این کلمه‌ها باشد', 'بعد از هر کلمه Enter یا ویرگول بزنید. شکل حروف، نیم‌فاصله و رقم فارسی یا انگلیسی فرقی ندارد. ستاره یعنی ادامه‌اش هر چه بود: تخفیف*', draft.any, () => changed()),
    tagField('all', 'همه‌ی این کلمه‌ها هم باشند', 'اختیاری', draft.all, () => changed()),
    tagField('none', 'هیچ‌کدام از این‌ها نباشد', 'مثلاً «خریدارم» یا «فروخته شد»', draft.none, () => changed()),
    h('fieldset', { class: 'field' }, h('legend', null, 'قیمت داخل متن، به تومان'), h('div', { class: 'pair' }, money('price_min', 'از'), money('price_max', 'تا')),
      h('small', null, 'قیمت‌هایی مثل «۲ میلیون و ۵۰۰ هزار» یا «۱۸٬۰۰۰٬۰۰۰ تومان» از متن خوانده می‌شوند. ریال به تومان تبدیل می‌شود.')),
    h('fieldset', { class: 'field' }, h('legend', null, 'گروه‌ها و کانال‌ها'), h('small', null, 'اگر چیزی انتخاب نکنید، همه بررسی می‌شوند.'),
      state.chats.length > 8 && h('input', { type: 'search', placeholder: 'جستجوی گروه', 'aria-label': 'جستجوی گروه', oninput: (e) => drawChats(e.target.value) }), chatList),
    senders,
    h('fieldset', { class: 'field' }, h('legend', null, 'نوع پیام'), choices('kinds', KINDS, 'checkbox', (v) => draft.kinds.includes(v), toggle(draft.kinds))),
    h('fieldset', { class: 'field' }, h('legend', null, 'زبان'), choices('languages', LANGUAGES, 'checkbox', (v) => draft.languages.includes(v), toggle(draft.languages)),
      h('small', null, 'اگر متن آن‌قدر کوتاه باشد که زبانش معلوم نشود، پیام رد نمی‌شود.')),
    h('fieldset', { class: 'field' }, h('legend', null, 'هشدار'), choices('deliver', { now: 'همان لحظه', digest: `روزی یک بار، ساعت ${state.settings.digest_at.replace(/\d/g, (d) => fa(Number(d)))}` }, 'radio', (v) => draft.deliver === v, (v) => { draft.deliver = v; })),
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, rule ? 'ذخیره‌ی تغییرات' : 'ساختن قانون'),
      h('button', { type: 'button', class: 'plain', onclick: () => show('found', picked) }, 'انصراف'),
      rule && h('button', { type: 'button', class: 'danger', onclick: attempt(async () => {
        if (!confirm(`قانون «${rule.name}» حذف شود؟ پیام‌هایی که پیدا کرده می‌مانند.`)) return;
        await request('DELETE', `/api/rules/${rule.id}`);
        note('قانون حذف شد.');
        await refresh(true);
        show('found', null);
      }) }, 'حذف قانون')));
    // Enter in a word field adds the word; it must not save a half-written rule
    form.addEventListener('input', () => { document.getElementById('note').textContent = ''; });
    form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest('.tags')) e.preventDefault(); });

    frame([h('div', { class: 'head' }, h('h2', null, rule ? `ویرایش «${rule.name}»` : 'قانون تازه')),
      h('div', { class: 'editor' }, form, h('aside', { class: 'trial', 'aria-label': 'امتحان قانون' },
        h('h3', null, 'امتحان روی پیام‌های اخیر'), trial,
        h('div', { class: 'field' }, h('label', { for: 'sample' }, 'یا متن خودتان'), h('textarea', { id: 'sample', oninput: (e) => { sample = e.target.value; changed(); } })), sampleBox))]);
    changed();
    drawRail();
    scrollTo(0, 0);
    if (!rule) document.getElementById('name').focus();
  }

  function settingsPage() {
    const { settings } = state;
    const save = (values, text) => attempt(async () => { await request('PUT', '/api/settings', values); await refresh(true); show('settings'); note(text); });
    const time = (id, value) => h('input', { type: 'time', id, value: value || '' });
    const paused = settings.paused_until * 1000 > Date.now();
    const pause = (hours) => save({ paused_until: Math.floor(Date.now() / 1000) + hours * 3600 }, `هشدارها تا ${fa(hours)} ساعت قطع شد.`);
    const download = (format) => attempt(async () => {
      const link = h('a', { href: URL.createObjectURL(await request('GET', `/api/export.${format}`)), download: `sohrab.${format}` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    return [h('div', { class: 'head' }, h('h2', null, 'تنظیمات')), h('div', { class: 'settings' },
      h('section', null, h('h3', null, 'هشدارها'),
        h('p', { class: 'hint' }, state.alerts === 'bot' ? 'هشدارها را بات خودتان می‌فرستد، پس گوشی زنگ می‌خورد.'
          : 'هشدارها به Saved Messages می‌روند و تلگرام برای آن‌ها زنگ نمی‌زند. برای شنیدن صدا، یک بات بسازید و SOHRAB_BOT_TOKEN را تنظیم کنید.'),
        paused ? h('p', null, `هشدارها تا ${when(settings.paused_until)} قطع است.`) : null,
        h('div', { class: 'buttons' }, paused ? h('button', { type: 'button', class: 'primary', onclick: save({ paused_until: 0 }, 'هشدارها وصل شد.') }, 'وصل کردن هشدارها')
          : [1, 8, 24].map((n) => h('button', { type: 'button', class: 'plain', onclick: pause(n) }, `قطع تا ${fa(n)} ساعت`)))),
      h('section', null, h('h3', null, 'ساعت‌های سکوت'), h('p', { class: 'hint' }, 'هشدارهای این بازه جمع می‌شوند و آخرش با هم می‌رسند.'),
        h('div', { class: 'pair' }, h('div', { class: 'field' }, h('label', { for: 'q1' }, 'از'), time('q1', settings.quiet_from)), h('div', { class: 'field' }, h('label', { for: 'q2' }, 'تا'), time('q2', settings.quiet_to))),
        h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'primary', onclick: attempt(() => {
          const [from, to] = ['q1', 'q2'].map((id) => document.getElementById(id).value);
          if (!from || !to) throw new Error('time');
          return save({ quiet_from: from, quiet_to: to }, 'ساعت‌های سکوت ذخیره شد.')();
        }) }, 'ذخیره'), settings.quiet_from && h('button', { type: 'button', class: 'plain', onclick: save({ quiet_from: null, quiet_to: null }, 'ساعت سکوت برداشته شد.') }, 'بدون سکوت'))),
      h('section', null, h('h3', null, 'خلاصه‌ی روزانه'), h('p', { class: 'hint' }, 'قانون‌هایی که هشدارشان روزی یک بار است، در این ساعت می‌رسند.'),
        h('div', { class: 'buttons' }, time('digest', settings.digest_at), h('button', { type: 'button', class: 'primary', onclick: attempt(() => {
          const value = document.getElementById('digest').value;
          if (!value) throw new Error('time');
          return save({ digest_at: value }, 'ساعت خلاصه ذخیره شد.')();
        }) }, 'ذخیره'))),
      h('section', null, h('h3', null, 'پیام‌های ذخیره شده'), h('p', { class: 'hint' }, 'فقط روی همین کامپیوتر نگه داشته می‌شوند.'),
        h('label', null, 'نگه‌داری تا ', h('select', { onchange: (e) => save({ keep_days: Number(e.target.value) }, 'ذخیره شد.')(e) },
          [[7, '۷ روز'], [30, '۳۰ روز'], [90, '۹۰ روز'], [365, 'یک سال'], [0, 'همیشه']].map(([v, l]) => h('option', { value: String(v), selected: v === settings.keep_days }, l)))),
        h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'plain', onclick: download('csv') }, 'دانلود CSV'), h('button', { type: 'button', class: 'plain', onclick: download('json') }, 'دانلود JSON'),
          h('button', { type: 'button', class: 'danger', onclick: attempt(async () => {
            if (!confirm('همه‌ی پیام‌های پیدا شده برای همیشه پاک شوند؟ قانون‌ها می‌مانند.')) return;
            await request('DELETE', '/api/hits');
            await refresh(true);
            note('پیام‌ها پاک شد.');
          }) }, 'پاک کردن پیام‌ها'))))];
  }

  function frame(content) {
    const tab = (name, label) => h('button', { type: 'button', 'aria-current': view === name || (name === 'found' && view === 'edit') ? 'page' : null, onclick: () => show(name, null) }, label);
    main.replaceChildren(h('nav', { 'aria-label': 'بخش‌ها' }, tab('found', 'پیدا شده‌ها'), tab('live', 'جریان زنده'), tab('settings', 'تنظیمات')), ...content);
  }
  async function open(name, rule) {
    view = name;
    picked = rule ?? null;
    query = '';
    shown.clear();
    refreshTrial = () => {};
    if (name === 'found') { hits = []; await loadHits(); }
    if (view !== name) return;
    drawRail();
    frame({ found: foundPage, live: livePage, settings: settingsPage }[name]());
    drawFound();
    drawLive();
    scrollTo(0, 0);
  }
  function show(name, rule) { return attempt(() => open(name, rule))(); }

  function lock() {
    state = null;
    app.replaceChildren(h('form', { class: 'lock', onsubmit: (e) => {
      e.preventDefault();
      const value = e.target.elements.key.value.trim();
      sessionStorage.setItem(STORE, value.includes('#') ? value.split('#')[1] : value);
      start();
    } }, h('h2', null, 'کلید پنل'), h('p', null, 'آدرس کاملی را که «sohrab run» چاپ کرده باز کنید، یا کلیدش را اینجا بچسبانید.'),
    h('input', { name: 'key', dir: 'ltr', autocomplete: 'off', 'aria-label': 'کلید پنل' }), h('button', { type: 'submit', class: 'primary' }, 'باز کردن')));
  }

  async function refresh(force = false) {
    const next = await request('GET', `/api/state${state && !force ? `?version=${encodeURIComponent(state.version)}` : ''}`);
    if (!next.rules) return false;
    state = next;
    drawRail();
    return true;
  }
  let timer;
  async function poll() {
    clearTimeout(timer);
    try {
      if (!document.hidden && await refresh()) {
        if (view === 'live') drawLive();
        if (view === 'edit') refreshTrial();
        if (view === 'found' && hits.length <= 50) { await loadHits(); if (view === 'found') drawFound(); }
      }
    } catch (error) {
      if (error.message === 'key') { lock(); return; }
      note(ERRORS.offline);
    }
    timer = setTimeout(poll, 3000);
  }
  async function start() {
    clearTimeout(timer);
    try { await refresh(true); } catch (error) {
      if (error.message === 'key') lock(); else { app.replaceChildren(h('p', { class: 'loading' }, ERRORS.offline)); timer = setTimeout(start, 3000); }
      return;
    }
    app.replaceChildren(rail, main);
    await show(window.sohrabDemo ? 'live' : 'found', null);
    timer = setTimeout(poll, 3000);
  }
  start();
})();
