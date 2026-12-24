// A port of text.py and match.py, so the panel can try a rule before it is saved.
// tests/cases.json runs against both; change them together.
const Match = (() => {
  const LETTERS = { ي: 'ی', ى: 'ی', ك: 'ک', ة: 'ه', ٱ: 'ا', '٬': ',', '٫': '.', '\u200c': ' ', '\u200b': ' ', ـ: '' };
  for (let i = 0; i < 10; i++) LETTERS[String.fromCharCode(0x6f0 + i)] = LETTERS[String.fromCharCode(0x660 + i)] = String(i);
  const swap = (s) => [...s].map((c) => LETTERS[c] ?? c).join('');
  const plain = (s) => swap(swap(s).normalize('NFKD')).toLowerCase().replace(/[\p{Mn}\p{Cf}]/gu, '');
  const normalize = (s) => plain(s).split(/\s+/u).filter(Boolean).join(' ');

  const SCRIPTS = {
    ko: /[\uac00-\ud7a3]/g, ja: /[\u3040-\u30ff]/g, zh: /[\u4e00-\u9fff]/g, ru: /[\u0400-\u04ff]/g,
    arabic: /[\u0620-\u064a\u0671-\u06d3]/g, latin: /[A-Za-z\u00c0-\u024f]/g,
  };
  const set = (s) => new Set(s.split(' '));
  const PERSIAN = set('از به که را این است با برای می در شد شده هست نیست های ها رو یه هم اگر اگه تا کرد کنید بود');
  const ARABIC = set('فی علی الی هذا هذه التی الذی عن مع ان ما لا قد کان بعد کل هل او ثم');
  const LATIN = {
    en: set('the and is are of to in for you with this that on have not be it we'),
    fr: set('le les des et est une dans pour vous que qui avec sur pas je nous du'),
    de: set('der die das und ist nicht ein eine mit fur auf ich sie wir zu den von'),
    es: set('el los las es una para por con que no se del como pero muy y'),
    it: set('il gli che di e una per con non sono del della come ma si piu'),
  };
  const count = (s, pattern) => (s.match(pattern) || []).length;

  function language(text) {
    const counts = Object.entries(SCRIPTS).map(([name, pattern]) => [name, count(text, pattern)]);
    if (counts.reduce((sum, [, n]) => sum + n, 0) < 3) return null;
    if (counts[1][1]) return 'ja';
    const script = counts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    if (script !== 'arabic' && script !== 'latin') return script;
    const words = normalize(text).match(/\p{L}+/gu) || [];
    if (script === 'arabic') {
      const fa = words.filter((w) => PERSIAN.has(w)).length + 2 * count(text, /[پچژگ]/g);
      const ar = words.filter((w) => ARABIC.has(w) || (w.startsWith('ال') && w.length > 4)).length + count(text, /ة/g);
      return ar > fa ? 'ar' : 'fa';
    }
    const scores = Object.entries(LATIN).map(([name, common]) => [name, words.filter((w) => common.has(w)).length]);
    const best = Math.max(...scores.map((s) => s[1]));
    const leaders = scores.filter((s) => s[1] === best);
    return best && leaders.length === 1 ? leaders[0][0] : null;
  }

  const SCALES = { هزار: 1e3, میلیون: 1e6, ملیون: 1e6, میلیارد: 1e9 };
  const CURRENCIES = { تومان: 1, تومن: 1, ریال: 0.1 };
  const COUNTED = set('نفر نفره عضو کیلومتر متر متری بازدید سال ساله تا دنبال کلمه قدم');
  const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);

  function number(token, scaled) {
    const parts = token.split(/[.,/]/);
    if (parts.length === 1) return Number(token);
    if (parts.length === 2 && (parts[1].length !== 3 || (!token.includes(',') && scaled))) return Number(parts.join('.'));
    if (parts[0].length <= 3 && parts.slice(1).every((p) => p.length === 3)) return Number(parts.join(''));
    return null;
  }

  function prices(text) {
    const tokens = normalize(text).match(/\d+(?:[.,/]\d+)*|\p{L}+/gu) || [];
    const get = (i) => tokens[i] ?? '';
    const digit = (i) => /^\d/.test(get(i));
    const found = [];
    let waiting = null;
    let i = 0;
    while (i < tokens.length) {
      if (!digit(i)) { i++; waiting = null; continue; }
      let total = 0, scale = 0, first, value;
      for (;;) {
        const step = own(SCALES, get(i + 1)) ?? 1;
        value = number(tokens[i], step > 1);
        total += (value ?? 0) * step;
        i += step > 1 ? 2 : 1;
        first = scale === 0;
        scale ||= step;
        const nested = own(SCALES, get(i + 2)) ?? 1;
        if (value === null || step === 1 || get(i) !== 'و' || !digit(i + 1) || !(nested > 1 && nested < step)) break;
        i++;
      }
      if (first && scale === 1 && value !== null && get(i) === 'تا' && digit(i + 1)) { waiting = value; i++; continue; }
      const rate = own(CURRENCIES, get(i));
      const counted = COUNTED.has(get(i)) && !(get(i) === 'تا' && digit(i + 1));
      if (value !== null && (rate || (scale > 1 && !counted))) {
        if (waiting !== null) found.push(Math.trunc(waiting * scale * (rate ?? 1)));
        found.push(Math.trunc(total * (rate ?? 1)));
      }
      waiting = null;
    }
    return found;
  }

  const escape = (s) => s.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
  function pattern(word) {
    word = normalize(word);
    const start = word.startsWith('*') ? '' : '(?<![\\p{L}\\p{N}_])';
    const end = word.endsWith('*') ? '' : '(?![\\p{L}\\p{N}_])';
    return new RegExp(start + escape(word.replace(/^[* ]+|[* ]+$/g, '')) + end, 'gu');
  }
  const hasWord = (text, word) => pattern(word).test(text);

  function check(rule, message) {
    const text = normalize(message.text);
    const result = {};
    if (rule.chats.length) result.chats = rule.chats.includes(message.chat_id);
    if (rule.senders.length) {
      result.senders = [String(message.sender_id ?? ''), (message.sender_username ?? '').toLowerCase()]
        .some((name) => name && rule.senders.includes(name));
    }
    if (rule.any.length) result.any = rule.any.some((w) => hasWord(text, w));
    if (rule.all.length) result.all = rule.all.every((w) => hasWord(text, w));
    if (rule.none.length) result.none = !rule.none.some((w) => hasWord(text, w));
    if (rule.languages.length) result.languages = rule.languages.includes(language(message.text) ?? rule.languages[0]);
    if (rule.kinds.length) {
      result.kinds = rule.kinds.includes(message.kind) || (rule.kinds.includes('link') && Boolean(message.has_link));
    }
    if (rule.price_min !== null || rule.price_max !== null) {
      const low = rule.price_min ?? 0;
      result.price = prices(message.text).some((p) => low <= p && (rule.price_max === null || p <= rule.price_max));
    }
    return result;
  }
  const matches = (rule, message) => rule.enabled && Object.values(check(rule, message)).every(Boolean);

  // Where the words are in the text as written: [start, end] pairs in order, for highlighting.
  function spans(text, words) {
    let clean = '';
    const at = [];
    let index = 0;
    for (const char of text) {
      let part = plain(char);
      if (/^\s+$/u.test(part)) part = clean === '' || clean.endsWith(' ') ? '' : ' ';
      for (let k = 0; k < part.length; k++) at.push([index, index + char.length]);
      clean += part;
      index += char.length;
    }
    const found = words.flatMap((w) => [...clean.matchAll(pattern(w))].map((m) => [at[m.index][0], at[m.index + m[0].length - 1][1]]));
    found.sort((a, b) => a[0] - b[0]);
    return found.reduce((list, span) => {
      const last = list.at(-1);
      if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
      else list.push([...span]);
      return list;
    }, []);
  }
  return { normalize, language, prices, check, matches, spans };
})();
if (typeof module !== 'undefined') module.exports = Match;
