// Nạp các file trình duyệt (public/js/core) vào Node để test, không cần bundler.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const core = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js', 'core');
const ctx = vm.createContext({});
for (const f of ['questions.js', 'game-logic.js']) vm.runInContext(readFileSync(join(core, f), 'utf8'), ctx, { filename: f });
export const G = ctx.GameLogic;
export const DATA = ctx.GAME_DATA;
