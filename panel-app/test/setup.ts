import { readFileSync } from 'node:fs';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// match.js is a classic script that defines Match, as the panel loads it
(globalThis as { Match?: unknown }).Match = new Function(`${readFileSync('public/match.js', 'utf8')}; return Match;`)();
afterEach(() => {
  cleanup();
  delete window.sohrabDemo;
});
