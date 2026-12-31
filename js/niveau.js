// The one scale of the app: 1 = A1, 2 = A2 … 6 = C2, halves are „plus“ levels. Used by the test, the course and the grammar.
import { S } from './store.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const NAME = { 1: 'A1', 1.5: 'A1+', 2: 'A2', 2.5: 'A2+', 3: 'B1', 3.5: 'B1+', 4: 'B2', 4.5: 'B2+', 5: 'C1', 5.5: 'C1+', 6: 'C2' };
/** Stage to start with. 101 and 102 are the two stages for beginners („Vorkurs“). */
export const START = { 1: 101, 1.5: 102, 2: 1, 2.5: 3, 3: 5, 3.5: 13, 4: 16, 4.5: 18, 5: 20, 5.5: 22, 6: 24 };
export const levelNumber = (name) => LEVELS.indexOf(String(name ?? '').slice(0, 2)) + 1 + (String(name ?? '').endsWith('+') ? 0.5 : 0);
/** Level of the learner as a number; A2 when nothing is known. */
export const myLevel = () => levelNumber(S.profile?.level) || 2;
/** Grammar level: from the test the mean of grammar and writing, otherwise the overall level.  */
export function gramLevel() {
  const r = S.profile?.result;
  if (r?.v === 2) return Math.max(1, Math.min(6, (r.raw.grammar + r.raw.writing) / 2));
  return r ? Math.min(2.5, myLevel()) : myLevel(); // the first test (before 31.12.2026) came out too high
}
export const isPre = (nr) => nr > 100;
export const stageLabel = (nr) => (isPre(nr) ? `Vorkurs ${nr - 100}` : `Etappe ${nr}`);
export const stageShort = (nr) => (isPre(nr) ? `V${nr - 100}` : String(nr));
