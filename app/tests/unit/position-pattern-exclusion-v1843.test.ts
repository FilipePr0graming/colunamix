import { test, expect } from '@playwright/test';
import {
  applyPositionMask,
  buildPositionPatternMatcher,
  collectPositionPatternExclusionsFromDraws,
  collectPositionPatternExclusionsFromPatterns,
  formatPositionPattern,
  normalizePositionMask,
  normalizePositionPatternExclusions,
  shouldExcludeByPositionPattern,
  toPositionPatternKey,
} from '../../src/shared/positionPatternExclusions';
import { collectCombinedPatternExclusionsFromDraws } from '../../src/shared/combinedPatternExclusions';
import { ChunkedGenerator, generateGames } from '../../src/shared/generator';
import { getColPatternArray, getRowPatternArray } from '../../src/shared/columns';
import { createDefaultExactGroupExclusions } from '../../src/shared/exactGroupExclusions';
import { createSafeBoxConfigClearSnapshot, parsePersistedGeneratorSettings } from '../../src/shared/generatorSettings';
import { GeneratorConfig } from '../../src/shared/types';

// Dados sintéticos: nenhuma leitura/escrita de banco real.
const mask = (...positions: number[]) => normalizePositionMask([1, 2, 3, 4, 5].map(p => positions.includes(p)));
const NONE = mask();

const draws = [
  { contest: 1, numbers: [1, 2, 3, 4, 6, 7, 8, 11, 12, 13, 16, 17, 18, 21, 22] },
  { contest: 2, numbers: [1, 2, 3, 6, 7, 8, 11, 12, 13, 16, 17, 18, 21, 22, 23] },
  { contest: 3, numbers: [1, 2, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 17, 19] },
  { contest: 4, numbers: [2, 3, 5, 7, 9, 10, 11, 13, 14, 15, 18, 20, 22, 24, 25] },
  { contest: 5, numbers: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 22, 23, 24, 25] },
];

const baseConfig: GeneratorConfig = {
  mode: 'lastN',
  lastN: draws.length,
  rangeStart: 0,
  rangeEnd: 0,
  dezenasPorJogo: 15,
  maxJogos: 1000000,
  fixas: [],
  fixasModo: 'contem',
  exclusions: [],
  patternExclusions: [],
  patternIncludes: [],
  exactGroupExclusions: createDefaultExactGroupExclusions(),
  noRepeatDrawn: false,
};

const baseline = generateGames(draws, baseConfig);

function expectedSurvivors(rowMask: boolean[], columnMask: boolean[], history: { numbers: number[] }[]) {
  const banned = history.map(d => ({
    row: getRowPatternArray(d.numbers),
    col: getColPatternArray(d.numbers),
  }));
  return baseline.filter(game => {
    const row = getRowPatternArray(game.numbers);
    const col = getColPatternArray(game.numbers);
    return !banned.some(b =>
      rowMask.every((on, i) => !on || row[i] === b.row[i]) &&
      columnMask.every((on, i) => !on || col[i] === b.col[i])
    );
  }).map(game => game.key);
}

function runWithMasks(rowMask: boolean[], columnMask: boolean[], history = draws) {
  const positionPatternExclusions = collectPositionPatternExclusionsFromDraws(history, rowMask, columnMask);
  const games = generateGames(draws, { ...baseConfig, positionPatternExclusions });
  return { positionPatternExclusions, keys: games.map(game => game.key) };
}

test('base sintética gera jogos suficientes para validar as exclusões', () => {
  expect(baseline.length).toBeGreaterThan(50);
});

test('máscara aplica somente as posições marcadas e formata com curinga', () => {
  expect(applyPositionMask([3, 4, 2, 3, 3], mask(1, 2))).toEqual([3, 4, null, null, null]);
  expect(formatPositionPattern([3, 4, null, null, null])).toBe('3,4,*,*,*');
  expect(toPositionPatternKey([3, null, null, null, 2], [null, null, null, null, null])).toBe('3,*,*,*,2|*,*,*,*,*');
  expect(normalizePositionMask(['x', true, 1, null, true, true])).toEqual([false, true, false, false, true]);
});

test('sem nenhuma posição marcada nada é puxado e o gerador fica igual', () => {
  expect(collectPositionPatternExclusionsFromDraws(draws, NONE, NONE)).toEqual([]);
  const { keys } = runWithMasks(NONE, NONE);
  expect(keys).toEqual(baseline.map(g => g.key));
});

test('L1 e L2 a N concursos: elimina jogos com os mesmos valores em L1/L2, independente das demais posições', () => {
  const rowMask = mask(1, 2);
  const { positionPatternExclusions, keys } = runWithMasks(rowMask, NONE);
  expect(positionPatternExclusions.every(item => item.columnValues.every(v => v === null))).toBe(true);
  expect(positionPatternExclusions.every(item => item.rowValues[2] === null && item.rowValues[3] === null && item.rowValues[4] === null)).toBe(true);
  expect(keys).toEqual(expectedSurvivors(rowMask, NONE, draws));
  expect(keys.length).toBeLessThan(baseline.length);

  const banned = new Set(draws.map(d => getRowPatternArray(d.numbers).slice(0, 2).join(',')));
  for (const key of keys) {
    const numbers = key.split(',').map(Number);
    expect(banned.has(getRowPatternArray(numbers).slice(0, 2).join(','))).toBe(false);
  }
});

test('exemplo 1: L1 L3 L5 + C1 C2 juntos formam um único padrão (Linha e Coluna do mesmo concurso)', () => {
  const rowMask = mask(1, 3, 5);
  const columnMask = mask(1, 2);
  const { positionPatternExclusions, keys } = runWithMasks(rowMask, columnMask);
  expect(positionPatternExclusions.every(item =>
    item.rowValues.filter(v => v !== null).length === 3 && item.columnValues.filter(v => v !== null).length === 2
  )).toBe(true);
  expect(keys).toEqual(expectedSurvivors(rowMask, columnMask, draws));

  // Combinado é mais restrito que só Linha: elimina menos (ou igual) jogos.
  const onlyRow = runWithMasks(rowMask, NONE).keys;
  expect(keys.length).toBeGreaterThanOrEqual(onlyRow.length);
});

test('combinado não elimina jogo que bate só na Linha de um concurso e só na Coluna de outro', () => {
  const items = [{ id: 'a', rowValues: [3, null, null, null, null], columnValues: [3, null, null, null, null] }];
  const matcher = buildPositionPatternMatcher(items);
  // Linha L1=3 e Coluna C1=3 no mesmo jogo → elimina.
  const both = [1, 2, 3, 6, 7, 8, 11, 12, 13, 16, 17, 18, 21, 22, 23];
  expect(getRowPatternArray(both)[0]).toBe(3);
  expect(getColPatternArray(both)[0]).not.toBe(3);
  expect(shouldExcludeByPositionPattern(both, matcher)).toBe(false);

  const fullHit = [1, 2, 4, 6, 7, 9, 11, 12, 14, 16, 17, 19, 21, 22, 24];
  expect(getRowPatternArray(fullHit)[0]).toBe(3);
  expect(getColPatternArray(fullHit)[0]).toBe(5);
  expect(shouldExcludeByPositionPattern(fullHit, matcher)).toBe(false);

  const match = [1, 2, 3, 7, 8, 9, 11, 12, 14, 17, 18, 19, 22, 23, 24];
  expect(getRowPatternArray(match)[0]).toBe(3);
  expect(getColPatternArray(match)[0]).toBe(2);
  const matcher2 = buildPositionPatternMatcher([{ id: 'b', rowValues: [3, null, null, null, null], columnValues: [2, null, null, null, null] }]);
  expect(shouldExcludeByPositionPattern(match, matcher2)).toBe(true);
});

test('exemplo 2: L1 L5 a N concursos', () => {
  const rowMask = mask(1, 5);
  const { keys } = runWithMasks(rowMask, NONE);
  expect(keys).toEqual(expectedSurvivors(rowMask, NONE, draws));
  expect(keys.length).toBeLessThan(baseline.length);
});

test('exemplo 3: C1 C5 a N concursos (só Coluna)', () => {
  const columnMask = mask(1, 5);
  const { positionPatternExclusions, keys } = runWithMasks(NONE, columnMask);
  expect(positionPatternExclusions.every(item => item.rowValues.every(v => v === null))).toBe(true);
  expect(keys).toEqual(expectedSurvivors(NONE, columnMask, draws));
  expect(keys.length).toBeLessThan(baseline.length);
});

test('exemplo 4: L1 L2 L3 L4 + C1 C2 C3 C5 a N concursos', () => {
  const rowMask = mask(1, 2, 3, 4);
  const columnMask = mask(1, 2, 3, 5);
  const { keys } = runWithMasks(rowMask, columnMask);
  expect(keys).toEqual(expectedSurvivors(rowMask, columnMask, draws));
});

test('cinco posições de Linha e Coluna equivalem à exclusão exata Linha + Coluna', () => {
  const all = mask(1, 2, 3, 4, 5);
  const { keys } = runWithMasks(all, all);
  const combined = generateGames(draws, { ...baseConfig, combinedPatternExclusions: collectCombinedPatternExclusionsFromDraws(draws) });
  expect(keys).toEqual(combined.map(g => g.key));
});

test('recorte histórico: só os N concursos informados entram na exclusão', () => {
  const rowMask = mask(1, 2);
  const lastTwo = draws.slice(-2);
  const { keys } = runWithMasks(rowMask, NONE, lastTwo);
  expect(keys).toEqual(expectedSurvivors(rowMask, NONE, lastTwo));
  expect(keys.length).toBeGreaterThanOrEqual(runWithMasks(rowMask, NONE).keys.length);
});

test('padrões repetidos são deduplicados e grupos com máscaras diferentes funcionam juntos', () => {
  const repeated = [...draws, ...draws];
  const once = collectPositionPatternExclusionsFromDraws(draws, mask(1, 2), NONE);
  const twice = collectPositionPatternExclusionsFromDraws(repeated, mask(1, 2), NONE);
  expect(twice.length).toBe(once.length);

  const fromPairs = collectPositionPatternExclusionsFromPatterns(
    draws.map(d => ({ rowPattern: getRowPatternArray(d.numbers), columnPattern: getColPatternArray(d.numbers) })),
    mask(1, 2),
    NONE
  );
  expect(fromPairs.map(i => toPositionPatternKey(i.rowValues, i.columnValues))).toEqual(once.map(i => toPositionPatternKey(i.rowValues, i.columnValues)));

  const mixed = [...once, ...collectPositionPatternExclusionsFromDraws(draws, NONE, mask(1, 5))];
  expect(buildPositionPatternMatcher(mixed).length).toBe(2);
  const keys = generateGames(draws, { ...baseConfig, positionPatternExclusions: mixed }).map(g => g.key);
  const rowOnly = new Set(expectedSurvivors(mask(1, 2), NONE, draws));
  const colOnly = new Set(expectedSurvivors(NONE, mask(1, 5), draws));
  expect(keys).toEqual(baseline.map(g => g.key).filter(k => rowOnly.has(k) && colOnly.has(k)));
});

test('normalização descarta itens inválidos, vazios e duplicados', () => {
  const normalized = normalizePositionPatternExclusions([
    { id: '1', rowValues: [3, null, null, null, null], columnValues: [null, null, null, null, null] },
    { id: '2', rowValues: [3, null, null, null, null], columnValues: [null, null, null, null, null] },
    { id: '3', rowValues: [null, null, null, null, null], columnValues: [null, null, null, null, null] },
    { id: '4', rowValues: [3, 3], columnValues: [null, null, null, null, null] },
    { id: '5', rowValues: [-1, null, null, null, null], columnValues: [null, null, null, null, null] },
    null as any,
  ]);
  expect(normalized.map(i => i.id)).toEqual(['1']);
  expect(normalizePositionPatternExclusions(undefined)).toEqual([]);
});

test('preview/contagem respeita a exclusão por posição (countOnly)', () => {
  const positionPatternExclusions = collectPositionPatternExclusionsFromDraws(draws, mask(2), NONE);
  const gen = new ChunkedGenerator(draws, { ...baseConfig, positionPatternExclusions, maxJogos: Number.MAX_SAFE_INTEGER, countOnly: true });
  let result = gen.generateNextChunk(1000000);
  while (result.hasMore) result = gen.generateNextChunk(1000000);
  const expected = expectedSurvivors(mask(2), NONE, draws);
  expect(gen.getProcessedCount()).toBe(expected.length);
  expect(expected.length).toBeLessThan(baseline.length);
});

test('configuração salva e "Limpar configurações" tratam a exclusão por posição', () => {
  const saved = parsePersistedGeneratorSettings(JSON.stringify({
    positionPatternExclusions: [{ id: 'x', rowValues: [3, null, null, null, null], columnValues: [null, null, null, null, null] }],
    positionPatternHistoryCount: 2000,
    positionPatternRowMask: [true, false, false, false, false],
    positionPatternColumnMask: [false, false, false, false, false],
  }));
  expect(saved?.positionPatternHistoryCount).toBe(2000);
  expect(normalizePositionPatternExclusions(saved?.positionPatternExclusions)).toHaveLength(1);

  const snapshot = createSafeBoxConfigClearSnapshot({
    mode: 'range' as const,
    rangeStart: 3600,
    rangeEnd: 3708,
    positionPatternExclusions: [{ id: 'x', rowValues: [3, null, null, null, null], columnValues: [null, null, null, null, null] }],
  });
  expect(snapshot.positionPatternExclusions).toEqual([]);
  expect(snapshot.rangeStart).toBe(3600);
});
