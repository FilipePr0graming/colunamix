import { getColPatternArray, getRowPatternArray } from './columns';
import { PositionPatternExclusion } from './types';

export const POSITION_PATTERN_SIZE = 5;
export const POSITION_PATTERN_WILDCARD = '*';
export const POSITION_PATTERN_SEPARATOR = '|';

export type PositionMask = boolean[];

export function createEmptyPositionMask(): PositionMask {
    return Array.from({ length: POSITION_PATTERN_SIZE }, () => false);
}

export function normalizePositionMask(mask?: unknown): PositionMask {
    const result = createEmptyPositionMask();
    if (!Array.isArray(mask)) return result;
    for (let index = 0; index < POSITION_PATTERN_SIZE; index++) {
        result[index] = mask[index] === true;
    }
    return result;
}

export function hasActivePositions(mask?: PositionMask | null): boolean {
    return Array.isArray(mask) && mask.some(Boolean);
}

/** Aplica a máscara ao padrão: posições desmarcadas viram null (ignoradas na comparação). */
export function applyPositionMask(pattern: number[], mask: PositionMask): (number | null)[] {
    return Array.from({ length: POSITION_PATTERN_SIZE }, (_, index) => (mask[index] ? pattern[index] : null));
}

export function formatPositionPattern(values: (number | null)[]): string {
    return values.map(value => (value === null || value === undefined ? POSITION_PATTERN_WILDCARD : String(value))).join(',');
}

export function toPositionPatternKey(rowValues: (number | null)[], columnValues: (number | null)[]): string {
    return `${formatPositionPattern(rowValues)}${POSITION_PATTERN_SEPARATOR}${formatPositionPattern(columnValues)}`;
}

function getMaskSignature(rowValues: (number | null)[], columnValues: (number | null)[]): string {
    const flags = [...rowValues, ...columnValues].map(value => (value === null ? '0' : '1'));
    return flags.join('');
}

function isValidPositionValues(values: unknown): values is (number | null)[] {
    return Array.isArray(values)
        && values.length === POSITION_PATTERN_SIZE
        && values.every(value => value === null || (Number.isSafeInteger(value) && (value as number) >= 0));
}

export function normalizePositionPatternExclusions(
    items?: PositionPatternExclusion[] | null
): PositionPatternExclusion[] {
    if (!Array.isArray(items)) return [];

    const seen = new Set<string>();
    const normalized: PositionPatternExclusion[] = [];

    for (const item of items) {
        if (!isValidPositionValues(item?.rowValues) || !isValidPositionValues(item?.columnValues)) continue;
        if (![...item.rowValues, ...item.columnValues].some(value => value !== null)) continue;

        const key = toPositionPatternKey(item.rowValues, item.columnValues);
        if (seen.has(key)) continue;
        seen.add(key);
        normalized.push({
            id: item.id || Math.random().toString(36).substr(2, 9),
            rowValues: [...item.rowValues],
            columnValues: [...item.columnValues],
        });
    }

    return normalized;
}

/**
 * Mantém somente as posições marcadas de cada par (padrão de Linha, padrão de Coluna).
 * Linha e Coluna marcadas juntas formam um único padrão (precisam coincidir no mesmo jogo).
 */
export function collectPositionPatternExclusionsFromPatterns(
    pairs: { rowPattern: number[]; columnPattern: number[] }[],
    rowMask: PositionMask,
    columnMask: PositionMask,
    createId: () => string = () => Math.random().toString(36).substr(2, 9)
): PositionPatternExclusion[] {
    const safeRowMask = normalizePositionMask(rowMask);
    const safeColumnMask = normalizePositionMask(columnMask);
    if (!hasActivePositions(safeRowMask) && !hasActivePositions(safeColumnMask)) return [];

    const result: PositionPatternExclusion[] = [];
    const seen = new Set<string>();

    for (const pair of pairs) {
        const rowValues = applyPositionMask(pair.rowPattern, safeRowMask);
        const columnValues = applyPositionMask(pair.columnPattern, safeColumnMask);
        const key = toPositionPatternKey(rowValues, columnValues);
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({ id: createId(), rowValues, columnValues });
    }

    return result;
}

/** Mesma regra, lendo os padrões diretamente dos concursos. */
export function collectPositionPatternExclusionsFromDraws(
    draws: { numbers: number[] }[],
    rowMask: PositionMask,
    columnMask: PositionMask,
    createId?: () => string
): PositionPatternExclusion[] {
    const pairs = draws.map(draw => ({
        rowPattern: getRowPatternArray(draw.numbers),
        columnPattern: getColPatternArray(draw.numbers),
    }));
    return collectPositionPatternExclusionsFromPatterns(pairs, rowMask, columnMask, createId);
}

export interface PositionPatternMatcherGroup {
    rowIndexes: number[];
    columnIndexes: number[];
    keys: Set<string>;
}

/** Agrupa as exclusões pela combinação de posições marcadas, para checagem O(1) por grupo. */
export function buildPositionPatternMatcher(
    items?: PositionPatternExclusion[] | null
): PositionPatternMatcherGroup[] {
    const groups = new Map<string, PositionPatternMatcherGroup>();

    for (const item of normalizePositionPatternExclusions(items)) {
        const signature = getMaskSignature(item.rowValues, item.columnValues);
        let group = groups.get(signature);
        if (!group) {
            group = {
                rowIndexes: item.rowValues.flatMap((value, index) => (value === null ? [] : [index])),
                columnIndexes: item.columnValues.flatMap((value, index) => (value === null ? [] : [index])),
                keys: new Set<string>(),
            };
            groups.set(signature, group);
        }
        group.keys.add(toPositionPatternKey(item.rowValues, item.columnValues));
    }

    return [...groups.values()];
}

export function matchesPositionPatternExclusion(
    rowPattern: number[],
    columnPattern: number[],
    matcher: PositionPatternMatcherGroup[]
): boolean {
    for (const group of matcher) {
        const rowValues: (number | null)[] = [null, null, null, null, null];
        const columnValues: (number | null)[] = [null, null, null, null, null];
        for (const index of group.rowIndexes) rowValues[index] = rowPattern[index];
        for (const index of group.columnIndexes) columnValues[index] = columnPattern[index];
        if (group.keys.has(toPositionPatternKey(rowValues, columnValues))) return true;
    }
    return false;
}

export function shouldExcludeByPositionPattern(
    numbers: number[],
    matcher: PositionPatternMatcherGroup[]
): boolean {
    if (matcher.length === 0) return false;
    return matchesPositionPatternExclusion(getRowPatternArray(numbers), getColPatternArray(numbers), matcher);
}
