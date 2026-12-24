const assert = require('node:assert/strict');
const Match = require('../sohrab/panel/match.js');
const cases = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));

for (const name of ['normalize', 'language', 'prices']) {
  for (const [text, expected] of cases[name]) assert.deepEqual(Match[name](text), expected, `${name}: ${text}`);
}
for (const [rule, message, expected] of cases.match) {
  assert.equal(Match.matches(rule, message), expected, `${JSON.stringify(rule)}: ${message.text}`);
}
const text = 'فروش 😀 لپ‌تاپ، كتاب و لپ  تاپ';
assert.deepEqual(Match.spans(text, ['لپ تاپ', 'کتاب']).map(([a, b]) => text.slice(a, b)), ['لپ‌تاپ', 'كتاب', 'لپ  تاپ']);
