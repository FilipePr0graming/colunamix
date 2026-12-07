import { CombinedPatternExclusion, ExactGroupExclusions, GeneratorConfig, HistoryRangeConfig, PositionPatternExclusion } from './types';
import { createDefaultExactGroupExclusions } from './exactGroupExclusions';

export const GENERATOR_SETTINGS_STORAGE_KEY = 'colunamix_generator_settings';

export interface PersistedGeneratorSettings extends Partial<Omit<GeneratorConfig, 'dezenasPorJogo' | 'fixas'>> {
    K?: number;
    fixas?: string;
    exactGroupExclusions?: ExactGroupExclusions;
    combinedPatternExclusions?: CombinedPatternExclusion[];
    exactGroupHistoryCounts?: Record<string, number>;
    combinedPatternHistoryCount?: number;
    positionPatternHistoryCount?: number;
    positionPatternRowMask?: boolean[];
    positionPatternColumnMask?: boolean[];
    patternPanelEnabled?: boolean;
    noRepeat?: boolean;
}

export function parsePersistedGeneratorSettings(raw: string | null): PersistedGeneratorSettings | null {
    if (!raw) return null;

    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

export function shouldPersistGeneratorSettings(hydrated: boolean): boolean {
    return hydrated;
}

export function isManualRangeConfig(config: Partial<HistoryRangeConfig> | null | undefined): boolean {
    return config?.mode === 'range';
}

export function createSafeBoxConfigClearSnapshot<T extends {
    mode?: GeneratorConfig['mode'];
    rangeStart?: number;
    rangeEnd?: number;
    K?: number;
    maxJogos?: number;
    fixas?: string;
    exclusions?: unknown[];
    patternIncludes?: unknown[];
    patternExclusions?: unknown[];
    combinedPatternExclusions?: CombinedPatternExclusion[];
    positionPatternExclusions?: PositionPatternExclusion[];
    exactGroupExclusions?: ExactGroupExclusions;
    exactGroupHistoryCounts?: Record<string, number>;
}>(state: T): T {
    return {
        ...state,
        fixas: '',
        exclusions: [],
        patternIncludes: [],
        patternExclusions: [],
        combinedPatternExclusions: [],
        positionPatternExclusions: [],
        exactGroupExclusions: createDefaultExactGroupExclusions(),
        exactGroupHistoryCounts: state.exactGroupHistoryCounts || {},
    };
}
