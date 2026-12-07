import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GeneratorConfig, GeneratedGame, DbStatus, LicenseStatus, CombinationPreview, Exclusion, PatternExclusion, ExactGroupCategory, ExactGroupExclusions, PatternStatsKind, PatternStatsRow, CombinedPatternExclusion, PositionPatternExclusion } from '../../shared/types';
import { parseNumbers, validatePattern, getColPatternArray, getRowPatternArray } from '../../shared/columns';
import { applyBulkPatternRuleAction, applyPatternRuleAction, PatternRuleAction } from '../../shared/patternRules';
import { filterPatternStatsRows, hasActivePatternPositions, parseOccurrenceLimit, PATTERN_POSITION_COUNT, type PatternStatsSort } from '../../shared/patternStats';
import { clampContestToDatabase } from '../../shared/contestLimits';
import { GENERATOR_SETTINGS_STORAGE_KEY, parsePersistedGeneratorSettings, shouldPersistGeneratorSettings } from '../../shared/generatorSettings';
import {
    EXACT_GROUP_CATEGORIES,
    EXACT_GROUP_INPUT_ERROR,
    createDefaultExactGroupExclusions,
    formatExactGroup,
    formatExactGroupInputText,
    normalizeExactGroupExclusions,
    parseExactGroupCategoryInput,
    toExactGroupKey,
} from '../../shared/exactGroupExclusions';
import {
    COMBINED_PATTERN_INPUT_ERROR,
    formatCombinedPatternInputText,
    normalizeCombinedPatternExclusions,
    parseCombinedPatternInput,
    toCombinedPatternKey,
} from '../../shared/combinedPatternExclusions';
import {
    collectPositionPatternExclusionsFromPatterns,
    createEmptyPositionMask,
    formatPositionPattern,
    hasActivePositions,
    normalizePositionMask,
    normalizePositionPatternExclusions,
    toPositionPatternKey,
} from '../../shared/positionPatternExclusions';
import GridPicker from './GridPicker';
import LotofacilGrid from './LotofacilGrid';
import PatternLagTooltip from './PatternLagTooltip';

interface Props { dbStatus: DbStatus | null; licenseStatus: LicenseStatus; }

const EXACT_GROUP_LABELS: Record<ExactGroupCategory, string> = {
    borderOdd: 'Borda - Ímpares',
    borderEven: 'Borda - Pares',
    coreOdd: 'Miolo - Ímpares',
    coreEven: 'Miolo - Pares',
    borderGeneral: 'Borda - Grupos Gerais',
    middleGeneral: 'Miolo - Grupos Gerais',
    prime: 'Números Primos',
    fibonacci: 'Números Fibonacci',
    oddNumbers: 'Números Ímpares',
    evenNumbers: 'Números Pares',
};

const EXACT_GROUP_PLACEHOLDERS: Record<ExactGroupCategory, string> = {
    borderOdd: '01,03,05,11,21,23',
    borderEven: '02,04,06,10,22,24',
    coreOdd: '07,13,19',
    coreEven: '08,12,14',
    borderGeneral: '01,02,03,11,21,22,23,24,25',
    middleGeneral: '07,08,12,13,17,18',
    prime: '03,11,13,19,23',
    fibonacci: '01,03,05,13,21',
    oddNumbers: '01,03,05,11,21,23',
    evenNumbers: '02,04,06,10,22,24',
};

const createExactGroupTextState = (): Record<ExactGroupCategory, string> => ({
    borderOdd: '',
    borderEven: '',
    coreOdd: '',
    coreEven: '',
    borderGeneral: '',
    middleGeneral: '',
    prime: '',
    fibonacci: '',
    oddNumbers: '',
    evenNumbers: '',
});

const createExactGroupHistoryCountState = (): Record<ExactGroupCategory, number> => ({
    borderOdd: 10,
    borderEven: 10,
    coreOdd: 10,
    coreEven: 10,
    borderGeneral: 10,
    middleGeneral: 10,
    prime: 10,
    fibonacci: 10,
    oddNumbers: 10,
    evenNumbers: 10,
});

const RADAR_HISTORICO_FEATURES = [
    'Buscar concursos por configuração personalizada',
    'Filtrar por pares e ímpares',
    'Filtrar por dezenas na borda',
    'Filtrar por números primos',
    'Analisar sequências entre dezenas',
    'Analisar intervalos numéricos',
    'Mostrar frequência de ocorrência',
    'Mostrar atraso atual',
    'Exibir concursos compatíveis com a configuração pesquisada',
];

const ADVANCED_GROUP_ENGINE_FEATURES = [
    'Processamento otimizado para muitos grupos de exclusão',
    'Prévia de impacto antes da geração',
    'Alerta de configuração pesada',
    'Melhor estabilidade em filtros complexos',
    'Análise de conflito entre grupos cadastrados',
    'Preparação para análises avançadas com histórico',
    'Melhor organização visual dos grupos',
    'Mais segurança antes de gerar jogos com muitos filtros',
];

const formatPatternPercent = (value: number) => `${value.toFixed(2).replace('.', ',')}%`;

const createPatternPositionState = (): string[] => Array.from({ length: PATTERN_POSITION_COUNT }, () => '');

interface GeneratorPatternTableProps {
    kind: PatternStatsKind;
    title: string;
    rows: PatternStatsRow[];
    rawCount: number;
    loading: boolean;
    error: string;
    noData: boolean;
    untilContest: string;
    minOccurrences: string;
    maxOccurrences: string;
    positions: string[];
    search: string;
    sequenceSearch: string;
    sort: PatternStatsSort;
    maxContest: number;
    onUntilContestChange: (value: string) => void;
    onMinOccurrencesChange: (value: string) => void;
    onMaxOccurrencesChange: (value: string) => void;
    onPositionsChange: (value: string[]) => void;
    onSearchChange: (value: string) => void;
    onSequenceSearchChange: (value: string) => void;
    onSortChange: (value: PatternStatsSort) => void;
    onApplyPattern: (row: PatternStatsRow, action: PatternRuleAction, kind: PatternStatsKind) => void;
    onApplyAllPatterns: (rows: PatternStatsRow[], action: PatternRuleAction, kind: PatternStatsKind) => void;
}

function patternTestId(patternKey: string): string {
    return patternKey.replace(/,/g, '-');
}

function sortButtonClass(active: boolean, tone: 'brand' | 'green' | 'amber' = 'brand'): string {
    const activeClass = tone === 'green'
        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
        : tone === 'amber'
            ? 'border-amber-300/60 bg-amber-400/20 text-amber-100'
            : 'border-brand-400/60 bg-brand-500/20 text-brand-100';

    return `h-7 w-7 rounded-md border text-[12px] font-black transition-colors ${active ? activeClass : 'border-white/10 bg-white/[0.03] text-gray-500 hover:border-white/20 hover:text-white'}`;
}

function GeneratorPatternTable({
    kind,
    title,
    rows,
    rawCount,
    loading,
    error,
    noData,
    untilContest,
    minOccurrences,
    maxOccurrences,
    positions,
    search,
    sequenceSearch,
    sort,
    maxContest,
    onUntilContestChange,
    onMinOccurrencesChange,
    onMaxOccurrencesChange,
    onPositionsChange,
    onSearchChange,
    onSequenceSearchChange,
    onSortChange,
    onApplyPattern,
    onApplyAllPatterns,
}: GeneratorPatternTableProps) {
    const kindLabel = kind === 'row' ? 'linha' : 'coluna';
    const positionPrefix = kind === 'row' ? 'L' : 'C';
    const minLimit = parseOccurrenceLimit(minOccurrences);
    const maxLimit = parseOccurrenceLimit(maxOccurrences);
    const invalidOccurrenceRange = minLimit !== null && maxLimit !== null && minLimit > maxLimit;
    const positionsActive = hasActivePatternPositions(positions);

    const updatePosition = (index: number, value: string) => {
        const digit = value.replace(/[^0-9]/g, '').slice(-1);
        const next = [...positions];
        next[index] = digit;
        onPositionsChange(next);
    };

    return (
        <div
            data-testid={`generator-pattern-${kind}-panel`}
            className="flex min-h-[500px] min-w-0 flex-col rounded-lg border border-white/10 bg-black/25"
        >
            <div className="shrink-0 border-b border-white/5 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <h4 className="text-[13px] font-black uppercase tracking-widest text-white">{title}</h4>
                        <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-gray-500">
                            {rows.length.toLocaleString('pt-BR')} de {rawCount.toLocaleString('pt-BR')} padrão(s) encontrados
                        </p>
                    </div>
                    <div className="flex items-center gap-1" data-testid={`generator-pattern-sortbar-${kind}`}>
                        <button
                            type="button"
                            title="Ordem decrescente"
                            aria-label={`Ordenar ${title} em ordem decrescente`}
                            data-testid={`generator-pattern-sort-${kind}-numeric-desc`}
                            onClick={() => onSortChange('numeric-desc')}
                            className={sortButtonClass(sort === 'numeric-desc')}
                        >
                            {'<'}
                        </button>
                        <button
                            type="button"
                            title="Ordem crescente"
                            aria-label={`Ordenar ${title} em ordem crescente`}
                            data-testid={`generator-pattern-sort-${kind}-numeric-asc`}
                            onClick={() => onSortChange('numeric-asc')}
                            className={sortButtonClass(sort === 'numeric-asc')}
                        >
                            {'>'}
                        </button>
                        <button
                            type="button"
                            title="Maiores ocorrências"
                            aria-label={`Ordenar ${title} por maiores ocorrências`}
                            data-testid={`generator-pattern-sort-${kind}-occurrences-desc`}
                            onClick={() => onSortChange('occurrences-desc')}
                            className={sortButtonClass(sort === 'occurrences-desc', 'green')}
                        >
                            +
                        </button>
                        <button
                            type="button"
                            title="Menores ocorrências"
                            aria-label={`Ordenar ${title} por menores ocorrências`}
                            data-testid={`generator-pattern-sort-${kind}-occurrences-asc`}
                            onClick={() => onSortChange('occurrences-asc')}
                            className={sortButtonClass(sort === 'occurrences-asc', 'amber')}
                        >
                            -
                        </button>
                    </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
                    <label>
                        <span className="desktop-label !mb-1 !text-[9px]">Analisar até concurso</span>
                        <input
                            type="number"
                            max={maxContest || undefined}
                            value={untilContest}
                            onChange={event => onUntilContestChange(event.target.value)}
                            data-testid={`generator-pattern-until-${kind}`}
                            className="desktop-control h-9 w-full !rounded-md !text-[12px]"
                            placeholder="Concurso"
                        />
                    </label>
                    <label>
                        <span className="desktop-label !mb-1 !text-[9px]">Mínimo de ocorrências</span>
                        <input
                            type="number"
                            min={0}
                            value={minOccurrences}
                            onChange={event => onMinOccurrencesChange(event.target.value)}
                            data-testid={`generator-pattern-min-${kind}`}
                            className="desktop-control h-9 w-full !rounded-md !text-[12px]"
                            placeholder="0"
                        />
                    </label>
                    <label>
                        <span className="desktop-label !mb-1 !text-[9px]">Máximo de ocorrências</span>
                        <input
                            type="number"
                            min={0}
                            value={maxOccurrences}
                            onChange={event => onMaxOccurrencesChange(event.target.value)}
                            data-testid={`generator-pattern-max-${kind}`}
                            className="desktop-control h-9 w-full !rounded-md !text-[12px]"
                            placeholder="Sem limite"
                        />
                    </label>
                    <label>
                        <span className="desktop-label !mb-1 !text-[9px]">Busca</span>
                        <input
                            type="text"
                            value={search}
                            onChange={event => onSearchChange(event.target.value)}
                            data-testid={`generator-pattern-search-${kind}`}
                            className="desktop-control h-9 w-full !rounded-md !font-mono !text-[12px]"
                            placeholder="4,3,3,3,2"
                        />
                    </label>
                </div>

                {invalidOccurrenceRange && (
                    <p
                        data-testid={`generator-pattern-occurrence-range-warning-${kind}`}
                        className="mt-2 text-[10px] font-bold text-amber-300"
                    >
                        O mínimo ({minLimit}) é maior que o máximo ({maxLimit}): nenhum padrão atende ao intervalo.
                    </p>
                )}

                <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                    <label>
                        <span className="desktop-label !mb-1 !text-[9px]">Busca por sequência</span>
                        <input
                            type="text"
                            value={sequenceSearch}
                            onChange={event => onSequenceSearchChange(event.target.value)}
                            data-testid={`generator-pattern-sequence-search-${kind}`}
                            className="desktop-control h-9 w-full !rounded-md !font-mono !text-[12px]"
                            placeholder="3,3,4"
                        />
                    </label>
                    <div data-testid={`generator-pattern-positions-${kind}`}>
                        <div className="flex items-center justify-between">
                            <span className="desktop-label !mb-1 !text-[9px]">Busca por posição</span>
                            {positionsActive && (
                                <button
                                    type="button"
                                    onClick={() => onPositionsChange(createPatternPositionState())}
                                    data-testid={`generator-pattern-positions-clear-${kind}`}
                                    className="mb-1 text-[9px] font-black uppercase tracking-widest text-gray-500 transition-colors hover:text-red-400"
                                >
                                    Limpar
                                </button>
                            )}
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                            {positions.map((value, index) => (
                                <label key={index} className="relative block">
                                    <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[8px] font-black text-gray-600">
                                        {positionPrefix}{index + 1}
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={1}
                                        value={value}
                                        onChange={event => updatePosition(index, event.target.value)}
                                        data-testid={`generator-pattern-position-${kind}-${index + 1}`}
                                        aria-label={`Posição ${index + 1} do padrão de ${kindLabel}`}
                                        title={`Posição ${index + 1} (${positionPrefix}${index + 1}). Vazio = qualquer valor.`}
                                        className="desktop-control h-9 w-full !rounded-md !pl-5 !pr-1 text-center !font-mono !text-[12px]"
                                        placeholder="-"
                                    />
                                </label>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => onApplyAllPatterns(rows, 'include', kind)}
                        data-testid={`generator-pattern-use-all-${kind}`}
                        className="h-8 rounded-md border border-blue-300/35 bg-blue-500/15 px-3 text-[9px] font-black uppercase tracking-widest text-blue-100 transition-colors hover:bg-blue-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={loading || noData || rows.length === 0}
                    >
                        Usar Todos
                    </button>
                    <button
                        type="button"
                        onClick={() => onApplyAllPatterns(rows, 'exclude', kind)}
                        data-testid={`generator-pattern-exclude-all-${kind}`}
                        className="h-8 rounded-md border border-red-300/35 bg-red-500/15 px-3 text-[9px] font-black uppercase tracking-widest text-red-100 transition-colors hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={loading || noData || rows.length === 0}
                    >
                        Excluir Todos
                    </button>
                </div>
            </div>

            <div
                data-testid={`generator-pattern-table-${kind}`}
                className="min-h-0 flex-1 overflow-auto custom-scrollbar"
            >
                <table className="w-full min-w-[480px] border-collapse text-left">
                    <thead className="sticky top-0 z-10 bg-[#10101a] text-[9px] uppercase tracking-widest text-gray-500">
                        <tr>
                            <th className="px-3 py-2">Padrão</th>
                            <th className="px-2 py-2 text-right">Ocorrências</th>
                            <th className="px-2 py-2 text-right">Última vez</th>
                            <th className="px-2 py-2 text-right">Atraso</th>
                            <th className="px-2 py-2 text-right">Percentual</th>
                            <th className="px-3 py-2 text-center">Ações</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-[11px]">
                        {noData ? (
                            <tr>
                                <td colSpan={6} className="px-3 py-10 text-center text-[10px] font-black uppercase tracking-widest text-gray-600">
                                    Importe concursos para visualizar os padrões.
                                </td>
                            </tr>
                        ) : loading ? (
                            <tr>
                                <td colSpan={6} className="px-3 py-10 text-center text-[10px] font-black uppercase tracking-widest text-gray-500">
                                    Calculando padrões...
                                </td>
                            </tr>
                        ) : error ? (
                            <tr>
                                <td colSpan={6} className="px-3 py-4 text-[12px] font-bold text-red-300">
                                    {error}
                                </td>
                            </tr>
                        ) : rows.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="px-3 py-10 text-center text-[10px] font-black uppercase tracking-widest text-gray-600">
                                    Nenhum padrão encontrado.
                                </td>
                            </tr>
                        ) : rows.map(row => (
                            <tr
                                key={`${kind}-${row.patternKey}`}
                                data-testid={`generator-pattern-row-${kind}-${patternTestId(row.patternKey)}`}
                                className="h-9 hover:bg-white/[0.035]"
                            >
                                <td className="whitespace-nowrap px-3 py-2 font-mono text-[12px] font-black text-brand-200">{row.patternKey}</td>
                                <td className="px-2 py-2 text-right font-bold tabular-nums text-gray-200">{row.occurrences.toLocaleString('pt-BR')}</td>
                                <td className="px-2 py-2 text-right font-bold tabular-nums text-gray-300">{row.lastContest}</td>
                                <td className="px-2 py-2 text-right font-black tabular-nums text-amber-200">
                                    <PatternLagTooltip
                                        lag={row.lag}
                                        recentLags={row.recentLags}
                                        testId={`pattern-lag-${kind}-${patternTestId(row.patternKey)}`}
                                    />
                                </td>
                                <td className="px-2 py-2 text-right font-bold tabular-nums text-gray-300">{formatPatternPercent(row.percentage)}</td>
                                <td className="px-3 py-1.5">
                                    <div className="flex items-center justify-center gap-1.5">
                                        <button
                                            type="button"
                                            title="Usar somente"
                                            aria-label={`Usar padrão de ${kindLabel} ${row.patternKey}`}
                                            onClick={() => onApplyPattern(row, 'include', kind)}
                                            data-testid={`generator-pattern-use-${kind}-${patternTestId(row.patternKey)}`}
                                            className="h-6 w-6 rounded-full border border-blue-300/50 bg-blue-500/20 text-[10px] font-black text-blue-100 transition-colors hover:bg-blue-500/35"
                                        >
                                            U
                                        </button>
                                        <button
                                            type="button"
                                            title="Excluir padrão"
                                            aria-label={`Excluir padrão de ${kindLabel} ${row.patternKey}`}
                                            onClick={() => onApplyPattern(row, 'exclude', kind)}
                                            data-testid={`generator-pattern-exclude-${kind}-${patternTestId(row.patternKey)}`}
                                            className="h-6 w-6 rounded-full border border-red-300/50 bg-red-500/20 text-[10px] font-black text-red-100 transition-colors hover:bg-red-500/35"
                                        >
                                            X
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

export default function Generator({ dbStatus, licenseStatus }: Props) {
    const [mode, setMode] = useState<'lastN' | 'range'>('lastN');
    const [lastN, setLastN] = useState(20);
    const [rangeStart, setRangeStart] = useState(dbStatus?.minContest || 1);
    const [rangeEnd, setRangeEnd] = useState(dbStatus?.maxContest || 9999);
    const [K, setK] = useState(15);
    const [maxJogos, setMaxJogos] = useState(5000);
    const [fixas, setFixas] = useState('');
    const [fixasModo, setFixasModo] = useState<'contem' | 'exato'>('contem');
    const [exclusions, setExclusions] = useState<Exclusion[]>([]);
    const [patternExclusions, setPatternExclusions] = useState<PatternExclusion[]>([]);
    const [patternIncludes, setPatternIncludes] = useState<PatternExclusion[]>([]);
    const [combinedPatternExclusions, setCombinedPatternExclusions] = useState<CombinedPatternExclusion[]>([]);
    const [combinedRowPatternInput, setCombinedRowPatternInput] = useState('');
    const [combinedColumnPatternInput, setCombinedColumnPatternInput] = useState('');
    const [combinedPatternError, setCombinedPatternError] = useState('');
    const [combinedPatternHistoryCount, setCombinedPatternHistoryCount] = useState(10);
    const [positionPatternExclusions, setPositionPatternExclusions] = useState<PositionPatternExclusion[]>([]);
    const [positionPatternRowMask, setPositionPatternRowMask] = useState<boolean[]>(() => createEmptyPositionMask());
    const [positionPatternColumnMask, setPositionPatternColumnMask] = useState<boolean[]>(() => createEmptyPositionMask());
    const [positionPatternHistoryCount, setPositionPatternHistoryCount] = useState(100);
    const [positionPatternError, setPositionPatternError] = useState('');
    const [exactGroupExclusions, setExactGroupExclusions] = useState<ExactGroupExclusions>(() => createDefaultExactGroupExclusions());
    const [exactGroupInputs, setExactGroupInputs] = useState<Record<ExactGroupCategory, string>>(() => createExactGroupTextState());
    const [exactGroupErrors, setExactGroupErrors] = useState<Record<ExactGroupCategory, string>>(() => createExactGroupTextState());
    const [exactGroupHistoryCounts, setExactGroupHistoryCounts] = useState<Record<ExactGroupCategory, number>>(() => createExactGroupHistoryCountState());
    const [patternTab, setPatternTab] = useState<'column' | 'row'>('row');
    const [patternInput, setPatternInput] = useState('');
    const [patternError, setPatternError] = useState('');
    const [patternPanelEnabled, setPatternPanelEnabled] = useState(true);
    const [rowPatternUntil, setRowPatternUntil] = useState('');
    const [rowPatternMinOccurrences, setRowPatternMinOccurrences] = useState('');
    const [rowPatternMaxOccurrences, setRowPatternMaxOccurrences] = useState('');
    const [rowPatternPositions, setRowPatternPositions] = useState<string[]>(createPatternPositionState);
    const [rowPatternSearch, setRowPatternSearch] = useState('');
    const [rowPatternSequenceSearch, setRowPatternSequenceSearch] = useState('');
    const [rowPatternSort, setRowPatternSort] = useState<PatternStatsSort>('occurrences-desc');
    const [rowPatternRows, setRowPatternRows] = useState<PatternStatsRow[]>([]);
    const [rowPatternLoading, setRowPatternLoading] = useState(false);
    const [rowPatternError, setRowPatternError] = useState('');
    const [columnPatternUntil, setColumnPatternUntil] = useState('');
    const [columnPatternMinOccurrences, setColumnPatternMinOccurrences] = useState('');
    const [columnPatternMaxOccurrences, setColumnPatternMaxOccurrences] = useState('');
    const [columnPatternPositions, setColumnPatternPositions] = useState<string[]>(createPatternPositionState);
    const [columnPatternSearch, setColumnPatternSearch] = useState('');
    const [columnPatternSequenceSearch, setColumnPatternSequenceSearch] = useState('');
    const [columnPatternSort, setColumnPatternSort] = useState<PatternStatsSort>('occurrences-desc');
    const [columnPatternRows, setColumnPatternRows] = useState<PatternStatsRow[]>([]);
    const [columnPatternLoading, setColumnPatternLoading] = useState(false);
    const [columnPatternError, setColumnPatternError] = useState('');
    const [noRepeat, setNoRepeat] = useState(false);
    const [colPatternMode, setColPatternMode] = useState<'exclude' | 'include'>('exclude');
    const [rowPatternMode, setRowPatternMode] = useState<'exclude' | 'include'>('exclude');
    const [historyPullCount, setHistoryPullCount] = useState(50);
    const [games, setGames] = useState<GeneratedGame[]>([]);
    const [generatedTotalCount, setGeneratedTotalCount] = useState(0);
    const [generatedDisplayLimit, setGeneratedDisplayLimit] = useState(500000);
    const [loading, setLoading] = useState(false);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [error, setError] = useState('');
    const [showHelp, setShowHelp] = useState(false);
    const [preview, setPreview] = useState<CombinationPreview | null>(null);
    const [massProgress, setMassProgress] = useState<{ current: number, total: number } | null>(null);
    const [pickingFor, setPickingFor] = useState<{ type: 'fixas' } | { type: 'exclusions', id: string } | null>(null);
    const [selectedGame, setSelectedGame] = useState<GeneratedGame | null>(null);
    const [showFilterGrids, setShowFilterGrids] = useState(false);
    const [notice, setNotice] = useState<{ tone: 'success' | 'info'; title: string; message: string } | null>(null);
    const [showRadarModal, setShowRadarModal] = useState(false);
    const [radarContactNotice, setRadarContactNotice] = useState(false);
    const [showGroupEngineModal, setShowGroupEngineModal] = useState(false);
    const [groupEngineContactNotice, setGroupEngineContactNotice] = useState(false);
    const [showSafeBoxClearConfirm, setShowSafeBoxClearConfirm] = useState(false);
    const [settingsHydrated, setSettingsHydrated] = useState(false);
    const resultsViewportRef = useRef<HTMLDivElement | null>(null);
    const previewRequestRef = useRef(0);
    const [resultsScrollTop, setResultsScrollTop] = useState(0);
    const [resultsViewportHeight, setResultsViewportHeight] = useState(480);

    const noData = !dbStatus || dbStatus.drawCount === 0;
    const maxContest = dbStatus?.maxContest || 0;
    const effectiveMax = maxJogos;
    const rowHeight = 36;
    const overscan = 12;

    // Listen for mass generation progress
    useEffect(() => {
        const unsubscribe = window.electronAPI.onGeneratorProgress((data) => {
            setMassProgress(data.current >= data.total ? null : data);
        });
        return unsubscribe;
    }, []);

    useEffect(() => {
        const el = resultsViewportRef.current;
        if (!el) return;

        const syncHeight = () => setResultsViewportHeight(el.clientHeight || 480);
        syncHeight();

        const ro = new ResizeObserver(syncHeight);
        ro.observe(el);

        return () => ro.disconnect();
    }, [games.length]);

    useEffect(() => {
        if (!notice) return;

        const timer = window.setTimeout(() => setNotice(null), 5000);
        return () => window.clearTimeout(timer);
    }, [notice]);

    useEffect(() => {
        if (!maxContest) return;
        if (rangeEnd > maxContest) setRangeEnd(maxContest);
        if (rangeStart > maxContest) setRangeStart(dbStatus?.minContest || 1);
    }, [maxContest, rangeEnd, rangeStart, dbStatus?.minContest]);

    useEffect(() => {
        if (!patternPanelEnabled || noData) {
            setRowPatternRows([]);
            setRowPatternError('');
            setRowPatternLoading(false);
            return;
        }

        let cancelled = false;
        const timer = window.setTimeout(async () => {
            setRowPatternLoading(true);
            setRowPatternError('');
            const safeUntil = rowPatternUntil.trim() ? Number(rowPatternUntil) : null;
            try {
                const rows = await window.electronAPI.patternStatsGet('row', safeUntil);
                if (!cancelled) setRowPatternRows(rows);
            } catch (e: any) {
                if (!cancelled) {
                    setRowPatternRows([]);
                    setRowPatternError(e?.message || 'Erro ao carregar padrões de linha.');
                }
            } finally {
                if (!cancelled) setRowPatternLoading(false);
            }
        }, 180);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [patternPanelEnabled, rowPatternUntil, noData, dbStatus?.drawCount]);

    useEffect(() => {
        if (!patternPanelEnabled || noData) {
            setColumnPatternRows([]);
            setColumnPatternError('');
            setColumnPatternLoading(false);
            return;
        }

        let cancelled = false;
        const timer = window.setTimeout(async () => {
            setColumnPatternLoading(true);
            setColumnPatternError('');
            const safeUntil = columnPatternUntil.trim() ? Number(columnPatternUntil) : null;
            try {
                const rows = await window.electronAPI.patternStatsGet('column', safeUntil);
                if (!cancelled) setColumnPatternRows(rows);
            } catch (e: any) {
                if (!cancelled) {
                    setColumnPatternRows([]);
                    setColumnPatternError(e?.message || 'Erro ao carregar padrões de coluna.');
                }
            } finally {
                if (!cancelled) setColumnPatternLoading(false);
            }
        }, 180);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [patternPanelEnabled, columnPatternUntil, noData, dbStatus?.drawCount]);

    // LocalStorage Persistence
    useEffect(() => {
        const config = parsePersistedGeneratorSettings(localStorage.getItem(GENERATOR_SETTINGS_STORAGE_KEY));
        if (config) {
            try {
                if (config.mode) setMode(config.mode);
                if (config.lastN) setLastN(config.lastN);
                if (config.rangeStart) setRangeStart(config.rangeStart);
                if (config.rangeEnd) setRangeEnd(config.rangeEnd);
                if (config.K) setK(config.K);
                if (typeof config.maxJogos === 'number') setMaxJogos(config.maxJogos);
                if (typeof config.fixas === 'string') setFixas(config.fixas);
                if (config.fixasModo) setFixasModo(config.fixasModo);
                if (config.exclusions) setExclusions(config.exclusions);
                if (config.patternExclusions) setPatternExclusions(config.patternExclusions);
                if (config.patternIncludes) setPatternIncludes(config.patternIncludes);
                if (config.combinedPatternExclusions) setCombinedPatternExclusions(normalizeCombinedPatternExclusions(config.combinedPatternExclusions));
                if (typeof config.combinedPatternHistoryCount === 'number') setCombinedPatternHistoryCount(Math.max(1, Math.trunc(config.combinedPatternHistoryCount || 1)));
                if (config.positionPatternExclusions) setPositionPatternExclusions(normalizePositionPatternExclusions(config.positionPatternExclusions));
                if (typeof config.positionPatternHistoryCount === 'number') setPositionPatternHistoryCount(Math.max(1, Math.trunc(config.positionPatternHistoryCount || 1)));
                if (config.positionPatternRowMask) setPositionPatternRowMask(normalizePositionMask(config.positionPatternRowMask));
                if (config.positionPatternColumnMask) setPositionPatternColumnMask(normalizePositionMask(config.positionPatternColumnMask));
                if (config.exactGroupExclusions) {
                    setExactGroupExclusions(normalizeExactGroupExclusions(config.exactGroupExclusions));
                }
                if (config.exactGroupHistoryCounts) {
                    setExactGroupHistoryCounts({ ...createExactGroupHistoryCountState(), ...config.exactGroupHistoryCounts });
                }
                if (typeof config.patternPanelEnabled === 'boolean') setPatternPanelEnabled(config.patternPanelEnabled);
                if (config.noRepeat !== undefined) setNoRepeat(config.noRepeat);
            } catch (e) {
                console.error('Erro ao carregar configurações salvas:', e);
            }
        }
        setSettingsHydrated(true);
    }, []);

    useEffect(() => {
        if (!shouldPersistGeneratorSettings(settingsHydrated)) return;

        const settings = {
            mode, lastN, rangeStart, rangeEnd, K, maxJogos,
            fixas, fixasModo, exclusions, patternExclusions, patternIncludes, exactGroupExclusions, noRepeat,
            combinedPatternExclusions, combinedPatternHistoryCount, colPatternMode, rowPatternMode, exactGroupHistoryCounts, patternPanelEnabled,
            positionPatternExclusions, positionPatternHistoryCount, positionPatternRowMask, positionPatternColumnMask
        };
        localStorage.setItem(GENERATOR_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    }, [settingsHydrated, mode, lastN, rangeStart, rangeEnd, K, maxJogos, fixas, fixasModo, exclusions, patternExclusions, patternIncludes, combinedPatternExclusions, combinedPatternHistoryCount, exactGroupExclusions, noRepeat, colPatternMode, rowPatternMode, exactGroupHistoryCounts, patternPanelEnabled, positionPatternExclusions, positionPatternHistoryCount, positionPatternRowMask, positionPatternColumnMask]);

    const buildGeneratorConfig = useCallback((maxJogosOverride?: number): GeneratorConfig => ({
        mode,
        lastN,
        rangeStart,
        rangeEnd,
        dezenasPorJogo: K,
        maxJogos: maxJogosOverride ?? maxJogos,
        fixas: parseNumbers(fixas),
        fixasModo,
        exclusions,
        patternExclusions,
        patternIncludes,
        combinedPatternExclusions,
        positionPatternExclusions,
        exactGroupExclusions,
        colPatternMode,
        rowPatternMode,
        noRepeatDrawn: noRepeat,
    }), [mode, lastN, rangeStart, rangeEnd, K, maxJogos, fixas, fixasModo, exclusions, patternExclusions, patternIncludes, combinedPatternExclusions, positionPatternExclusions, exactGroupExclusions, colPatternMode, rowPatternMode, noRepeat]);

    useEffect(() => {
        if (noData) {
            setPreview(null);
            return;
        }

        const requestId = ++previewRequestRef.current;
        const timer = window.setTimeout(async () => {
            try {
                const config = buildGeneratorConfig();
                const res = await window.electronAPI.generatorPreview(config, { requestId });
                if (previewRequestRef.current !== requestId) return;
                setPreview(res);
            } catch (e: any) {
                if (previewRequestRef.current !== requestId) return;
                setPreview(null);
                setError(e?.message || 'Erro ao calcular a pré-visualização.');
            }
        }, 220);

        return () => window.clearTimeout(timer);
    }, [noData, buildGeneratorConfig]);

    useEffect(() => {
        if (games.length === 0 && generatedTotalCount === 0) return;
        setGames([]);
        setGeneratedTotalCount(0);
        setSelectedGame(null);
        setResultsScrollTop(0);
    }, [mode, lastN, rangeStart, rangeEnd, K, maxJogos, fixas, fixasModo, exclusions, patternExclusions, patternIncludes, combinedPatternExclusions, positionPatternExclusions, exactGroupExclusions, colPatternMode, rowPatternMode, noRepeat]);

    const handleGenerate = async () => {
        if (noData) { setError('Importe concursos primeiro na aba "Importar CSV".'); return; }
        setLoading(true); setError(''); setNotice(null); setGames([]); setGeneratedTotalCount(0); setResultsScrollTop(0);
        try {
            const result = await window.electronAPI.generatorGenerateWithCount(buildGeneratorConfig(effectiveMax));
            setGames(result.games || []);
            setGeneratedTotalCount(result.totalCount || 0);
            setGeneratedDisplayLimit(result.displayLimit || 500000);
            if (!result.games || result.totalCount === 0) {
                setError('Nenhum jogo gerado. Verifique se há concursos importados e ajuste os parâmetros.');
            }
        } catch (e: any) {
            setError(e.message || 'Erro desconhecido ao gerar jogos.');
        } finally {
            setLoading(false);
        }
    };

    const handleMassGenerate = async () => {
        if (noData) return;
        const total = preview?.totalCombinations && !preview.isPartial ? Math.min(maxJogos, preview.totalCombinations) : maxJogos;
        setLoading(true); setError(''); setNotice(null); setMassProgress({ current: 0, total: Math.max(total, 1) });
        try {
            const res = await window.electronAPI.generatorSaveMass(buildGeneratorConfig(), total);
            if (res.success) {
                setNotice({
                    tone: 'success',
                    title: 'Lote salvo',
                    message: `${res.count.toLocaleString('pt-BR')} jogos foram salvos no TXT sem carregar tudo na tela.`,
                });
            } else if (res.error) {
                setError(res.error);
            }
        } catch (e: any) {
            setError(e.message || 'Erro na geração massiva.');
        } finally {
            setLoading(false);
            setMassProgress(null);
        }
    };

    const handleExport = async () => {
        if (generatedTotalCount > games.length) {
            await handleMassGenerate();
            return;
        }

        const content = games.map(g => g.key).join('\n') + '\n';
        const saved = await window.electronAPI.exportSave(content);
        if (saved) {
            setNotice({
                tone: 'success',
                title: 'TXT exportado',
                message: `${games.length.toLocaleString('pt-BR')} jogo(s) exportado(s) com sucesso.`,
            });
        }
    };

    const handleClearResults = () => {
        setGames([]);
        setGeneratedTotalCount(0);
        setSelectedGame(null);
        setMassProgress(null);
        setError('');
        setResultsScrollTop(0);
    };

    const openRadarModal = () => {
        setRadarContactNotice(false);
        setShowRadarModal(true);
    };

    const closeRadarModal = () => {
        setShowRadarModal(false);
        setRadarContactNotice(false);
    };

    const openGroupEngineModal = () => {
        setGroupEngineContactNotice(false);
        setShowGroupEngineModal(true);
    };

    const closeGroupEngineModal = () => {
        setShowGroupEngineModal(false);
        setGroupEngineContactNotice(false);
    };

    const handleExportConfig = async () => {
        const settings = {
            mode, lastN, rangeStart, rangeEnd, K, maxJogos,
            fixas, fixasModo, exclusions, patternExclusions, patternIncludes, combinedPatternExclusions, exactGroupExclusions, noRepeat,
            combinedPatternHistoryCount, colPatternMode, rowPatternMode, exactGroupHistoryCounts, patternPanelEnabled,
            positionPatternExclusions, positionPatternHistoryCount, positionPatternRowMask, positionPatternColumnMask
        };
        const success = await window.electronAPI.generatorExportConfig(settings);
        if (success) {
            setNotice({
                tone: 'success',
                title: 'Configuração salva',
                message: 'As configurações atuais do gerador foram exportadas.',
            });
        }
    };

    const handleImportConfig = async () => {
        try {
            const config = await window.electronAPI.generatorImportConfig();
            if (config) {
                if (config.mode) setMode(config.mode);
                if (config.lastN) setLastN(config.lastN);
                if (config.rangeStart) setRangeStart(config.rangeStart);
                if (config.rangeEnd) setRangeEnd(config.rangeEnd);
                if (config.K) setK(config.K);
                if (typeof config.maxJogos === 'number') setMaxJogos(config.maxJogos);
                if (typeof config.fixas === 'string') setFixas(config.fixas);
                if (config.fixasModo) setFixasModo(config.fixasModo);
                if (config.exclusions) setExclusions(config.exclusions);
                if (config.patternExclusions) setPatternExclusions(config.patternExclusions);
                if (config.patternIncludes) setPatternIncludes(config.patternIncludes);
                setCombinedPatternExclusions(normalizeCombinedPatternExclusions(config.combinedPatternExclusions));
                if (typeof config.combinedPatternHistoryCount === 'number') setCombinedPatternHistoryCount(Math.max(1, Math.trunc(config.combinedPatternHistoryCount || 1)));
                setPositionPatternExclusions(normalizePositionPatternExclusions(config.positionPatternExclusions));
                if (typeof config.positionPatternHistoryCount === 'number') setPositionPatternHistoryCount(Math.max(1, Math.trunc(config.positionPatternHistoryCount || 1)));
                setPositionPatternRowMask(normalizePositionMask(config.positionPatternRowMask));
                setPositionPatternColumnMask(normalizePositionMask(config.positionPatternColumnMask));
                setExactGroupExclusions(normalizeExactGroupExclusions(config.exactGroupExclusions));
                if (config.exactGroupHistoryCounts) {
                    setExactGroupHistoryCounts({ ...createExactGroupHistoryCountState(), ...config.exactGroupHistoryCounts });
                }
                if (config.noRepeat !== undefined) setNoRepeat(config.noRepeat);
                if (config.colPatternMode) setColPatternMode(config.colPatternMode);
                if (config.rowPatternMode) setRowPatternMode(config.rowPatternMode);
                if (typeof config.patternPanelEnabled === 'boolean') setPatternPanelEnabled(config.patternPanelEnabled);
                setNotice({
                    tone: 'success',
                    title: 'Configuração carregada',
                    message: 'As opções do gerador foram restauradas com sucesso.',
                });
            }
        } catch (e: any) {
            setError(e.message || 'Erro ao importar configuração');
        }
    };

    const formatNumber = (n: number) => {
        return n.toLocaleString('pt-BR');
    };

    const FullNumberBadge = ({ n, label }: { n: number, label: string }) => (
        <div className="flex items-center gap-2 px-3 py-1.5 glass-card !rounded-full border-white/5 group relative" title={n.toLocaleString('pt-BR')}>
            <span className="text-[10px] text-gray-500 font-medium">{label}:</span>
            <span className="text-[11px] text-brand-300 font-black tabular-nums">{formatNumber(n)}</span>
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-black/90 border border-white/10 rounded text-[9px] text-white opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-50">
                Valor Real: {n.toLocaleString('pt-BR')}
            </div>
        </div>
    );

    const addExclusion = () => {
        setExclusions([...exclusions, { id: Math.random().toString(36).substr(2, 9), type: 'dozens', values: [] }]);
    };

    const removeExclusion = (id: string) => {
        setExclusions(exclusions.filter(e => e.id !== id));
    };

    const updateExclusion = (id: string, updates: Partial<Exclusion>) => {
        setExclusions(exclusions.map(e => e.id === id ? { ...e, ...updates } : e));
    };

    const clearAllExclusions = () => {
        if (confirm('Tem certeza que deseja remover todas as regras de exclusão?')) {
            setExclusions([]);
        }
    };

    const updateExactGroupInput = (category: ExactGroupCategory, value: string) => {
        setExactGroupInputs(prev => ({ ...prev, [category]: formatExactGroupInputText(value) }));
        if (exactGroupErrors[category]) {
            setExactGroupErrors(prev => ({ ...prev, [category]: '' }));
        }
    };

    const updateExactGroupHistoryCount = (category: ExactGroupCategory, value: string) => {
        setExactGroupHistoryCounts(prev => ({
            ...prev,
            [category]: value === '' ? 0 : Math.max(1, Math.trunc(Number(value) || 1)),
        }));
    };

    const addExactGroup = (category: ExactGroupCategory) => {
        const parsed = parseExactGroupCategoryInput(exactGroupInputs[category], category);
        if (!parsed.valid) {
            setExactGroupErrors(prev => ({ ...prev, [category]: parsed.error || EXACT_GROUP_INPUT_ERROR }));
            return;
        }

        const nextKey = toExactGroupKey(parsed.numbers);
        const alreadyExists = exactGroupExclusions[category].some(group => toExactGroupKey(group) === nextKey);
        if (alreadyExists) {
            setExactGroupErrors(prev => ({ ...prev, [category]: 'Este grupo já foi adicionado.' }));
            return;
        }

        setExactGroupExclusions(prev => ({
            ...prev,
            [category]: [...prev[category], parsed.numbers],
        }));
        setExactGroupInputs(prev => ({ ...prev, [category]: '' }));
        setExactGroupErrors(prev => ({ ...prev, [category]: '' }));
    };

    const removeExactGroup = (category: ExactGroupCategory, index: number) => {
        setExactGroupExclusions(prev => ({
            ...prev,
            [category]: prev[category].filter((_, groupIndex) => groupIndex !== index),
        }));
    };

    const clearExactGroups = (category: ExactGroupCategory) => {
        if (exactGroupExclusions[category].length === 0) return;
        if (confirm(`Remover todos os grupos de ${EXACT_GROUP_LABELS[category]}?`)) {
            setExactGroupExclusions(prev => ({ ...prev, [category]: [] }));
            setExactGroupErrors(prev => ({ ...prev, [category]: '' }));
        }
    };

    const applyExactGroupHistory = async (category: ExactGroupCategory) => {
        if (noData) {
            setError('Importe concursos primeiro na aba "Dados".');
            return;
        }

        const count = Math.max(1, Math.trunc(exactGroupHistoryCounts[category] || 1));
        setHistoryLoading(true);
        setError('');

        try {
            const range = {
                mode,
                lastN: count,
                rangeStart,
                rangeEnd,
            };
            const pulled = await window.electronAPI.generatorApplyExactGroupHistory(count, category, range);
            const existing = new Set(exactGroupExclusions[category].map(toExactGroupKey));
            const groupsToAdd = (pulled.groups || []).filter(group => {
                const key = toExactGroupKey(group);
                if (existing.has(key)) return false;
                existing.add(key);
                return true;
            });

            if (groupsToAdd.length > 0) {
                setExactGroupExclusions(prev => ({
                    ...prev,
                    [category]: [...prev[category], ...groupsToAdd],
                }));
            }
            setExactGroupErrors(prev => ({ ...prev, [category]: '' }));

            const drawsLabel = `${pulled.drawsUsed.toLocaleString('pt-BR')} concurso${pulled.drawsUsed !== 1 ? 's' : ''}`;
            const limitMessage = pulled.drawsUsed < pulled.requested
                ? ` A solicitação foi limitada aos ${pulled.drawsUsed.toLocaleString('pt-BR')} concursos disponíveis.`
                : '';
            setNotice({
                tone: groupsToAdd.length > 0 ? 'success' : 'info',
                title: 'Grupos históricos aplicados',
                message: groupsToAdd.length > 0
                    ? `${groupsToAdd.length} grupo(s) de ${EXACT_GROUP_LABELS[category]} adicionados a partir de ${drawsLabel}.${limitMessage}`
                    : `Nenhum grupo novo de ${EXACT_GROUP_LABELS[category]} foi encontrado em ${drawsLabel}.${limitMessage}`,
            });
        } catch (e: any) {
            setError(e?.message || 'Erro ao puxar grupos históricos.');
        } finally {
            setHistoryLoading(false);
        }
    };

    const showContestLimitNotice = () => {
        if (!maxContest) return;
        setNotice({
            tone: 'info',
            title: 'Concurso ajustado',
            message: `O banco possui concursos até o número ${maxContest}. O valor foi ajustado para o último concurso disponível.`,
        });
    };

    const updateRangeEnd = (value: string) => {
        if (value === '') {
            setRangeEnd(0);
            return;
        }
        const result = clampContestToDatabase(Number(value), maxContest);
        setRangeEnd(result.value);
        if (result.adjusted) showContestLimitNotice();
    };

    const updatePatternUntil = (kind: PatternStatsKind, value: string) => {
        if (value === '') {
            if (kind === 'row') setRowPatternUntil('');
            else setColumnPatternUntil('');
            return;
        }
        const result = clampContestToDatabase(Number(value), maxContest);
        if (kind === 'row') setRowPatternUntil(String(result.value));
        else setColumnPatternUntil(String(result.value));
        if (result.adjusted) showContestLimitNotice();
    };

    const addPatternExclusion = () => {
        const res = validatePattern(patternInput, K);
        if (!res.valid) {
            setPatternError(res.error || 'Padrão inválido.');
            return;
        }

        setPatternError('');

        const activeMode = patternTab === 'column' ? colPatternMode : rowPatternMode;
        const targetList = activeMode === 'include' ? patternIncludes : patternExclusions;

        const exists = targetList.some(p => p.type === patternTab && p.pattern.join(',') === res.numbers.join(','));
        if (exists) {
            setPatternError('Este padrão já foi adicionado.');
            return;
        }

        const nextItem: PatternExclusion = {
            id: Math.random().toString(36).substr(2, 9),
            type: patternTab,
            pattern: res.numbers
        };

        if (activeMode === 'include') {
            setPatternIncludes([...patternIncludes, nextItem]);
        } else {
            setPatternExclusions([...patternExclusions, nextItem]);
        }

        setPatternInput('');
    };

    const removePatternExclusion = (id: string) => {
        setPatternExclusions(patternExclusions.filter(p => p.id !== id));
        setPatternIncludes(patternIncludes.filter(p => p.id !== id));
    };

    const clearAllPatternExclusions = () => {
        if (confirm('Tem certeza que deseja remover todos os padrões de linha/coluna?')) {
            setPatternExclusions([]);
            setPatternIncludes([]);
        }
    };

    const addCombinedPatternExclusion = () => {
        const parsed = parseCombinedPatternInput(combinedRowPatternInput, combinedColumnPatternInput, K);
        if (!parsed.valid) {
            setCombinedPatternError(parsed.error || COMBINED_PATTERN_INPUT_ERROR);
            return;
        }

        const nextKey = toCombinedPatternKey(parsed.rowPattern, parsed.columnPattern);
        if (combinedPatternExclusions.some(item => toCombinedPatternKey(item.rowPattern, item.columnPattern) === nextKey)) {
            setCombinedPatternError('Esta combinação já foi adicionada.');
            return;
        }

        setCombinedPatternExclusions(prev => [...prev, {
            id: Math.random().toString(36).substr(2, 9),
            rowPattern: parsed.rowPattern,
            columnPattern: parsed.columnPattern,
        }]);
        setCombinedRowPatternInput('');
        setCombinedColumnPatternInput('');
        setCombinedPatternError('');
    };

    const removeCombinedPatternExclusion = (id: string) => {
        setCombinedPatternExclusions(prev => prev.filter(item => item.id !== id));
    };

    const clearCombinedPatternExclusions = () => {
        if (combinedPatternExclusions.length === 0) return;
        if (confirm('Remover todas as combinações de Linha + Coluna?')) {
            setCombinedPatternExclusions([]);
            setCombinedPatternError('');
        }
    };

    const applyCombinedPatternHistory = async () => {
        if (noData) {
            setError('Importe concursos primeiro na aba "Dados".');
            return;
        }

        const count = Math.max(1, Math.trunc(combinedPatternHistoryCount || 1));
        setHistoryLoading(true);
        setError('');

        try {
            const range = {
                mode,
                lastN: count,
                rangeStart,
                rangeEnd,
            };
            const pulled = await window.electronAPI.generatorApplyCombinedPatternHistory(count, range);
            const existing = new Set(combinedPatternExclusions.map(item => toCombinedPatternKey(item.rowPattern, item.columnPattern)));
            const toAdd = (pulled.combinations || []).filter(item => {
                const key = toCombinedPatternKey(item.rowPattern, item.columnPattern);
                if (existing.has(key)) return false;
                existing.add(key);
                return true;
            });

            if (toAdd.length > 0) {
                setCombinedPatternExclusions(prev => [...prev, ...toAdd]);
            }
            setCombinedPatternError('');

            const drawsLabel = `${pulled.drawsUsed.toLocaleString('pt-BR')} concurso${pulled.drawsUsed !== 1 ? 's' : ''}`;
            const limitMessage = pulled.drawsUsed < pulled.requested
                ? ` A solicitação foi limitada aos ${pulled.drawsUsed.toLocaleString('pt-BR')} concursos disponíveis.`
                : '';
            setNotice({
                tone: toAdd.length > 0 ? 'success' : 'info',
                title: 'Combinações aplicadas',
                message: toAdd.length > 0
                    ? `${toAdd.length} combinação(ões) de Linha + Coluna adicionadas a partir de ${drawsLabel}.${limitMessage}`
                    : `Nenhuma combinação nova de Linha + Coluna foi encontrada em ${drawsLabel}.${limitMessage}`,
            });
        } catch (e: any) {
            setError(e?.message || 'Erro ao puxar combinações históricas.');
        } finally {
            setHistoryLoading(false);
        }
    };

    const togglePositionPatternMask = (kind: 'row' | 'column', index: number) => {
        const setter = kind === 'row' ? setPositionPatternRowMask : setPositionPatternColumnMask;
        setter(prev => prev.map((value, i) => (i === index ? !value : value)));
        if (positionPatternError) setPositionPatternError('');
    };

    const removePositionPatternExclusion = (id: string) => {
        setPositionPatternExclusions(prev => prev.filter(item => item.id !== id));
    };

    const clearPositionPatternExclusions = () => {
        if (positionPatternExclusions.length === 0) return;
        if (confirm('Remover todas as exclusões por posição?')) {
            setPositionPatternExclusions([]);
            setPositionPatternError('');
        }
    };

    const applyPositionPatternHistory = async () => {
        if (noData) {
            setError('Importe concursos primeiro na aba "Dados".');
            return;
        }
        if (!hasActivePositions(positionPatternRowMask) && !hasActivePositions(positionPatternColumnMask)) {
            setPositionPatternError('Marque pelo menos uma posição de Linha (L1–L5) ou Coluna (C1–C5).');
            return;
        }

        const count = Math.max(1, Math.trunc(positionPatternHistoryCount || 1));
        setHistoryLoading(true);
        setError('');

        try {
            const range = { mode, lastN: count, rangeStart, rangeEnd };
            const pulled = await window.electronAPI.generatorApplyCombinedPatternHistory(count, range);
            const collected = collectPositionPatternExclusionsFromPatterns(pulled.combinations || [], positionPatternRowMask, positionPatternColumnMask);
            const existing = new Set(positionPatternExclusions.map(item => toPositionPatternKey(item.rowValues, item.columnValues)));
            const toAdd = collected.filter(item => {
                const key = toPositionPatternKey(item.rowValues, item.columnValues);
                if (existing.has(key)) return false;
                existing.add(key);
                return true;
            });

            if (toAdd.length > 0) {
                setPositionPatternExclusions(prev => [...prev, ...toAdd]);
            }
            setPositionPatternError('');

            const drawsLabel = `${pulled.drawsUsed.toLocaleString('pt-BR')} concurso${pulled.drawsUsed !== 1 ? 's' : ''}`;
            const limitMessage = pulled.drawsUsed < pulled.requested
                ? ` A solicitação foi limitada aos ${pulled.drawsUsed.toLocaleString('pt-BR')} concursos disponíveis.`
                : '';
            setNotice({
                tone: toAdd.length > 0 ? 'success' : 'info',
                title: 'Exclusão por posição aplicada',
                message: toAdd.length > 0
                    ? `${toAdd.length} padrão(ões) por posição adicionados a partir de ${drawsLabel}.${limitMessage}`
                    : `Nenhum padrão novo por posição foi encontrado em ${drawsLabel}.${limitMessage}`,
            });
        } catch (e: any) {
            setError(e?.message || 'Erro ao puxar padrões por posição.');
        } finally {
            setHistoryLoading(false);
        }
    };

    const handleApplyHistory = async () => {
        if (noData) {
            setError('Importe concursos primeiro na aba "Dados".');
            return;
        }
        setHistoryLoading(true);
        setError('');
        try {
            const range = {
                mode,
                lastN: historyPullCount,
                rangeStart,
                rangeEnd,
            };

            const scope = patternTab === 'column' ? 'column' : 'row';
            const pulled = await window.electronAPI.generatorApplyHistory(historyPullCount, scope, range);

            const existing = new Set(
                patternExclusions
                    .filter(p => p.type === patternTab)
                    .map(p => p.pattern.join(','))
            );

            const toAdd = (pulled.patterns || []).filter(p => !existing.has(p.pattern.join(',')));
            if (toAdd.length > 0) {
                setPatternExclusions(prev => [...prev, ...toAdd]);
            }

            const drawsLabel = `${pulled.drawsUsed.toLocaleString('pt-BR')} concurso${pulled.drawsUsed !== 1 ? 's' : ''}`;
            if (toAdd.length === 0) {
                setNotice({
                    tone: 'info',
                    title: 'Histórico analisado',
                    message: `Nenhum padrão novo foi encontrado. Foram lidos ${drawsLabel} do histórico disponível.`,
                });
            } else if (pulled.drawsUsed < pulled.requested) {
                setNotice({
                    tone: 'info',
                    title: 'Histórico aplicado',
                    message: `${toAdd.length} padrão(ões) adicionados usando ${drawsLabel} disponíveis até o fim da faixa.`,
                });
            } else {
                setNotice({
                    tone: 'success',
                    title: 'Histórico aplicado',
                    message: `${toAdd.length} padrão(ões) adicionados a partir de ${drawsLabel}.`,
                });
            }
        } catch (e: any) {
            setError(e?.message || 'Erro ao puxar padrões históricos.');
        } finally {
            setHistoryLoading(false);
        }
    };

    const applyPatternFromPanel = (row: PatternStatsRow, action: PatternRuleAction, kind: PatternStatsKind) => {
        const result = applyPatternRuleAction({
            includes: patternIncludes,
            exclusions: patternExclusions,
            rule: { type: kind, pattern: row.pattern },
            action,
        });

        setPatternIncludes(result.includes);
        setPatternExclusions(result.exclusions);
        setPatternTab(kind);

        const hasIncludesForKind = result.includes.some(item => item.type === kind);
        if (kind === 'column') {
            setColPatternMode(action === 'include' || hasIncludesForKind ? 'include' : 'exclude');
        } else {
            setRowPatternMode(action === 'include' || hasIncludesForKind ? 'include' : 'exclude');
        }

        const actionLabel = action === 'include' ? 'usar somente' : 'excluir';
        const movedMessage = action === 'include'
            ? 'O padrão saiu dos excluídos e entrou em usar somente.'
            : 'O padrão saiu de usar somente e entrou nos excluídos.';

        setNotice({
            tone: result.status === 'already-exists' ? 'info' : 'success',
            title: result.status === 'already-exists' ? 'Padrão já estava na lista' : 'Padrão aplicado',
            message: result.status === 'moved'
                ? movedMessage
                : `Padrão ${row.patternKey} adicionado ao painel de ${actionLabel}.`,
        });
    };

    const applyAllPatternsFromPanel = (rows: PatternStatsRow[], action: PatternRuleAction, kind: PatternStatsKind) => {
        if (rows.length === 0) {
            setNotice({
                tone: 'info',
                title: 'Nenhum padrão encontrado',
                message: 'Nenhum padrão encontrado para aplicar.',
            });
            return;
        }

        const result = applyBulkPatternRuleAction({
            includes: patternIncludes,
            exclusions: patternExclusions,
            rules: rows.map(row => ({ type: kind, pattern: row.pattern })),
            action,
        });

        setPatternIncludes(result.includes);
        setPatternExclusions(result.exclusions);
        setPatternTab(kind);

        const hasIncludesForKind = result.includes.some(item => item.type === kind);
        if (kind === 'column') {
            setColPatternMode(action === 'include' || hasIncludesForKind ? 'include' : 'exclude');
        } else {
            setRowPatternMode(action === 'include' || hasIncludesForKind ? 'include' : 'exclude');
        }

        const kindLabel = kind === 'row' ? 'Linha' : 'Coluna';
        const actionLabel = action === 'include' ? 'Usar' : 'Excluir';
        const changed = result.added + result.moved;
        setNotice({
            tone: changed > 0 ? 'success' : 'info',
            title: `${kindLabel} / ${actionLabel} Todos`,
            message: `${result.found.toLocaleString('pt-BR')} encontrado(s): ${changed.toLocaleString('pt-BR')} aplicado(s) e ${result.alreadyExisting.toLocaleString('pt-BR')} já existente(s).`,
        });
    };

    const clearBoxConfigsPreservingNumbers = () => {
        setFixas('');
        setExclusions([]);
        setPatternIncludes([]);
        setPatternExclusions([]);
        setCombinedPatternExclusions([]);
        setCombinedRowPatternInput('');
        setCombinedColumnPatternInput('');
        setCombinedPatternError('');
        setPositionPatternExclusions([]);
        setPositionPatternError('');
        setExactGroupExclusions(createDefaultExactGroupExclusions());
        setExactGroupInputs(createExactGroupTextState());
        setExactGroupErrors(createExactGroupTextState());
        setShowSafeBoxClearConfirm(false);
        setNotice({
            tone: 'success',
            title: 'Configurações limpas com sucesso',
            message: 'Grupos, padrões, dezenas fixas e regras de exclusão foram removidos. Concurso inicial, concurso final, volume e configurações-base foram mantidos.',
        });
    };

    const rowPatternPanelRows = React.useMemo(() => filterPatternStatsRows(rowPatternRows, {
        searchText: rowPatternSearch,
        sequenceSearchText: rowPatternSequenceSearch,
        minOccurrences: rowPatternMinOccurrences,
        maxOccurrences: rowPatternMaxOccurrences,
        positions: rowPatternPositions,
        sort: rowPatternSort,
        variationSearch: true,
    }), [rowPatternRows, rowPatternSearch, rowPatternSequenceSearch, rowPatternMinOccurrences, rowPatternMaxOccurrences, rowPatternPositions, rowPatternSort]);

    const columnPatternPanelRows = React.useMemo(() => filterPatternStatsRows(columnPatternRows, {
        searchText: columnPatternSearch,
        sequenceSearchText: columnPatternSequenceSearch,
        minOccurrences: columnPatternMinOccurrences,
        maxOccurrences: columnPatternMaxOccurrences,
        positions: columnPatternPositions,
        sort: columnPatternSort,
        variationSearch: true,
    }), [columnPatternRows, columnPatternSearch, columnPatternSequenceSearch, columnPatternMinOccurrences, columnPatternMaxOccurrences, columnPatternPositions, columnPatternSort]);

    // Calculate combined excluded dozens for visualization
    const allExcludedDozens = React.useMemo(() => 
        Array.from(new Set(exclusions.flatMap(e => e.values))).sort((a, b) => a - b)
    , [exclusions]);

    const totalExactGroups = React.useMemo(
        () => EXACT_GROUP_CATEGORIES.reduce((total, category) => total + exactGroupExclusions[category].length, 0),
        [exactGroupExclusions]
    );

    const visibleResults = React.useMemo(() => {
        const total = Math.min(games.length, 5000);
        const start = Math.max(0, Math.floor(resultsScrollTop / rowHeight) - overscan);
        const end = Math.min(total, Math.ceil((resultsScrollTop + resultsViewportHeight) / rowHeight) + overscan);
        return {
            total,
            start,
            end,
            topPad: start * rowHeight,
            bottomPad: Math.max(0, (total - end) * rowHeight),
        };
    }, [games.length, resultsScrollTop, resultsViewportHeight, rowHeight]);

    return (
        <div className="h-full flex flex-col gap-3 overflow-auto">
            {/* Header */}
            <div className="flex items-center justify-between shrink-0">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    Gerador de Jogos
                </h2>
                <div className="flex gap-2">
                    <button onClick={handleImportConfig}
                        className="text-[10px] text-gray-400 hover:text-brand-300 transition-colors px-3 py-1 rounded border border-white/10 hover:border-brand-500/30 flex items-center gap-1.5">
                        📂 Abrir Config
                    </button>
                    <button onClick={handleExportConfig}
                        className="text-[10px] text-gray-400 hover:text-brand-300 transition-colors px-3 py-1 rounded border border-white/10 hover:border-brand-500/30 flex items-center gap-1.5">
                        💾 Salvar Config
                    </button>
                    <button onClick={() => setShowHelp(!showHelp)}
                        className="text-[10px] text-gray-400 hover:text-brand-300 transition-colors px-3 py-1 rounded border border-white/10 hover:border-brand-500/30">
                        {showHelp ? '✕' : '❓ Ajuda'}
                    </button>
                </div>
            </div>

            {/* Help panel */}
            {showHelp && (
                <div className="glass-card p-4 text-sm text-gray-400 space-y-2 animate-fade-in shrink-0">
                    <h3 className="text-brand-300 font-semibold text-sm">Como usar o gerador:</h3>
                    <ul className="list-disc list-inside space-y-1 text-xs">
                        <li><strong className="text-gray-300">Base:</strong> escolha "Últimos N concursos" (ex: 20 mais recentes) ou "Faixa" para definir um range específico (Do → Ao).</li>
                        <li><strong className="text-gray-300">Dezenas/jogo (K):</strong> quantos números por jogo (padrão Lotofácil = 15, apostas maiores = 16..21).</li>
                        <li><strong className="text-gray-300">Fixas:</strong> dezenas que devem estar em todos os jogos. Ex: <code className="text-brand-400">01,16,21</code></li>
                        <li><strong className="text-gray-300">Excluídas:</strong> dezenas que nunca podem aparecer. Ex: <code className="text-brand-400">05,10</code></li>
                        <li><strong className="text-gray-300">Não repetir sorteados:</strong> evita que jogos gerados sejam idênticos a resultados reais do período.</li>
                        <li><strong className="text-gray-300">Exportar TXT:</strong> salva um arquivo com 1 jogo por linha no formato <code className="text-brand-400">01,02,03,...,15</code> (sem espaços).</li>
                    </ul>
                </div>
            )}

            {/* No data warning */}
            {noData && (
                <div className="glass-card p-4 border-amber-500/30 bg-amber-500/5 shrink-0 animate-fade-in">
                    <p className="text-amber-400 text-sm font-medium flex items-center gap-2">
                        ⚠️ Nenhum concurso importado. Vá em <strong>"Importar CSV"</strong> e carregue seus resultados primeiro.
                    </p>
                </div>
            )}

            {/* Section 0: Discrete Metrics Bar */}
            <div className="flex items-center gap-6 mb-4 px-1 animate-premium">
                <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-brand-500 shadow-[0_0_8px_rgba(99,102,241,0.5)]"></span>
                    <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Sistema Ativo</span>
                </div>
                {preview && preview.drawCount > 0 && (
                    <div className="flex gap-4 ml-auto">
                        <div className="flex items-center gap-2 px-3 py-1.5 glass-card !rounded-full border-white/5">
                            <span className="text-[10px] text-gray-500 font-medium">Base:</span>
                            <span className="text-[11px] text-brand-300 font-black tabular-nums">{preview.drawCount}</span>
                        </div>
                        <div className="flex items-center gap-3 px-3 py-1.5 glass-card !rounded-full border-white/5">
                            <span className="text-[10px] text-gray-500 font-medium">Grupos:</span>
                            <div className="flex gap-2">
                                {preview.patternsPerCol.map((count, i) => (
                                    <div key={i} className="flex items-baseline gap-0.5" title={`Coluna ${i + 1}`}>
                                        <span className="text-[8px] text-gray-600 font-bold">C{i + 1}</span>
                                        <span className="text-[11px] text-brand-300 font-black tabular-nums">{count}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <FullNumberBadge n={preview.totalCombinations} label={preview.isPartial ? 'Capacidade+' : 'Capacidade'} />
                        {preview.hasRowExclusions && (
                            <span className="text-[10px] text-amber-500 cursor-help" title="A capacidade real pode ser menor devido aos filtros de linha ativos.">⚠️</span>
                        )}
                    </div>
                )}
            </div>

            {/* Config Panel */}
            <div className="glass-card p-6 shrink-0 animate-premium space-y-8">
                {/* 01. Base de Análise */}
                <section>
                    <div className="section-header">
                        <h3 className="section-title">01. Fonte de Dados e Período</h3>
                    </div>
                    <div className="grid grid-cols-12 gap-6 items-end">
                        <div className="col-span-3">
                            <label className="desktop-label">Modo de Seleção</label>
                            <select data-testid="generator-history-mode" value={mode} onChange={e => setMode(e.target.value as 'lastN' | 'range')} className="desktop-control desktop-select w-full">
                                <option value="lastN">Últimos N concursos</option>
                                <option value="range">Faixa Manual (Concurso ID)</option>
                            </select>
                        </div>

                        {mode === 'lastN' ? (
                            <div className="col-span-9 flex items-center gap-8">
                                <div className="flex-1">
                                    <div className="flex justify-between items-center mb-2">
                                        <label className="desktop-label !mb-0">Profundidade da Análise</label>
                                        <span className="text-[11px] font-black text-brand-400 tabular-nums">{lastN} CONCURSOS</span>
                                    </div>
                                    <input type="range" min={10} max={200} value={lastN}
                                        onChange={e => setLastN(Number(e.target.value))}
                                        className="w-full h-1.5 accent-brand-500 cursor-pointer bg-white/5 rounded-full" />
                                </div>
                                <input type="number" value={lastN}
                                    data-testid="generator-last-n-input"
                                    onChange={e => setLastN(e.target.value === '' ? 0 : Number(e.target.value))}
                                    className="desktop-control w-[72px] text-center font-bold" />
                            </div>
                        ) : (
                            <>
                                <div className="col-span-3">
                                    <label className="desktop-label">Concurso Inicial</label>
                                    <input type="number" value={rangeStart}
                                        data-testid="generator-contest-start"
                                        onChange={e => setRangeStart(e.target.value === '' ? 0 : Number(e.target.value))}
                                        className="desktop-control w-full tabular-nums" />
                                </div>
                                <div className="col-span-3">
                                    <label className="desktop-label">Concurso Final</label>
                                    <input type="number" value={rangeEnd}
                                        max={maxContest || undefined}
                                        data-testid="generator-contest-final"
                                        onChange={e => updateRangeEnd(e.target.value)}
                                        className="desktop-control w-full tabular-nums" />
                                </div>
                            </>
                        )}
                    </div>
                </section>

                {/* 02. Parâmetros do Jogo */}
                <section>
                    <div className="section-header">
                        <h3 className="section-title">02. Configuração das Apostas</h3>
                    </div>
                    <div className="grid grid-cols-12 gap-6 items-end">
                        <div className="col-span-2">
                            <label className="desktop-label">Dezenas (K)</label>
                            <select value={K} onChange={e => setK(Number(e.target.value))} className="desktop-control desktop-select w-full font-bold">
                                {[15, 16, 17, 18, 19, 20, 21].map(v => (
                                    <option key={v} value={v}>{v}</option>
                                ))}
                            </select>
                        </div>
                        <div className="col-span-3">
                            <label className="desktop-label">Volume de Apostas</label>
                            <div className="relative">
                                <input type="number" value={maxJogos}
                                    data-testid="generator-max-games-input"
                                    onChange={e => setMaxJogos(e.target.value === '' ? 0 : Number(e.target.value))}
                                    className="desktop-control w-full tabular-nums font-bold" />
                                {preview && !preview.isPartial && preview.totalCombinations > 0 && (
                                    <button onClick={() => setMaxJogos(preview.totalCombinations)}
                                        className="absolute right-3 top-[11px] text-[10px] text-brand-500 hover:text-brand-400 font-black uppercase tracking-tighter"
                                        title="Máximo Disponível">MAX</button>
                                )}
                            </div>
                        </div>
                        <div className="col-span-7">
                            <div className="flex justify-between items-center mb-2">
                                <label className="desktop-label !mb-0">Dezenas Fixas Obrigatórias</label>
                                <div className="flex bg-white/5 rounded-lg p-0.5 border border-white/5">
                                    {(['contem', 'exato'] as const).map(m => (
                                        <button key={m} onClick={() => setFixasModo(m)}
                                            className={`px-3 py-1 text-[9px] uppercase font-black rounded-md transition-all ${fixasModo === m ? 'bg-brand-500 text-white shadow-lg' : 'text-gray-500 hover:text-gray-400'}`}>
                                            {m === 'contem' ? 'Indiv.' : 'Grupo'}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <div className="relative flex-1">
                                    <input type="text" value={fixas} onChange={e => setFixas(e.target.value)}
                                        data-testid="fixed-numbers-input"
                                        className="desktop-control w-full font-mono text-brand-300" placeholder="Ex: 01, 12, 25..." />
                                </div>
                                <button onClick={() => setPickingFor({ type: 'fixas' })}
                                    data-testid="fixed-numbers-picker"
                                    className="btn-premium-secondary w-[40px] !p-0 flex items-center justify-center text-lg">
                                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                </section>

                {/* 03. Regras de Exclusão */}
                <section>
                    <div className="section-header">
                        <div className="flex items-center gap-3">
                            <h3 className="section-title">03. Filtragem e Exclusões</h3>
                            {exclusions.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[9px] text-red-500 font-black tabular-nums">
                                    {exclusions.length}
                                </span>
                            )}
                        </div>
                        <div className="flex gap-4">
                            {exclusions.length > 0 && (
                                <button onClick={clearAllExclusions} className="text-[9px] text-gray-500 hover:text-red-500 font-bold uppercase tracking-widest transition-colors">
                                    Limpar Todas
                                </button>
                            )}
                            <button onClick={addExclusion} className="text-[10px] text-brand-400 hover:text-brand-300 font-black uppercase tracking-widest flex items-center gap-2 transition-colors">
                                <span className="text-sm">+</span> Nova Regra
                            </button>
                        </div>
                    </div>

                    {exclusions.length === 0 ? (
                        <div className="py-6 flex flex-col items-center justify-center glass-card border-dashed border-white/5 bg-white/[0.01]">
                            <p className="text-[11px] text-gray-600 font-medium italic">Nenhuma regra de exclusão ativa.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-4 gap-4 max-h-[160px] overflow-y-auto pr-2 custom-scrollbar">
                            {exclusions.map((rule) => (
                                <div key={rule.id} className="p-3 bg-white/[0.02] border border-white/5 rounded-xl hover:border-white/10 transition-all flex flex-col gap-3 group relative">
                                    <div className="flex items-center justify-between">
                                        <div className="flex bg-white/5 rounded-md p-0.5 border border-white/5 scale-90 origin-left">
                                            {(['dozens', 'group'] as const).map(m => (
                                                <button key={m} onClick={() => updateExclusion(rule.id, { type: m })}
                                                    className={`px-2 py-0.5 text-[8px] uppercase font-black rounded transition-all ${rule.type === m ? 'bg-red-500 text-white shadow-sm' : 'text-gray-600 hover:text-gray-500'}`}>
                                                    {m === 'dozens' ? 'Dzs' : 'Grp'}
                                                </button>
                                            ))}
                                        </div>
                                        <button onClick={() => removeExclusion(rule.id)}
                                            className="w-5 h-5 flex items-center justify-center text-gray-700 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100 italic font-black">
                                            ×
                                        </button>
                                    </div>
                                    <div className="flex gap-2">
                                        <div className="flex-1 h-[32px] bg-black/40 rounded border border-white/5 px-2 flex items-center overflow-hidden">
                                            <span className="text-[10px] font-mono text-brand-300 truncate tracking-tighter">
                                                {rule.values.length > 0 ? rule.values.map(n => n.toString().padStart(2, '0')).join(', ') : '--'}
                                            </span>
                                        </div>
                                        <button onClick={() => setPickingFor({ type: 'exclusions', id: rule.id })}
                                            className="w-[32px] h-[32px] shrink-0 bg-white/5 border border-white/10 rounded hover:bg-white/10 text-brand-300 flex items-center justify-center transition-all text-[10px]">
                                            🖱️
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                {/* 04. Exclusão por Grupo de Dezenas */}
                <section className="animate-fade-in border-t border-white/5 pt-6" data-testid="exact-group-exclusions">
                    <div className="section-header">
                        <div className="flex items-center gap-3">
                            <h3 className="section-title">04. Exclusão por Grupo de Dezenas</h3>
                            {totalExactGroups > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[9px] text-red-400 font-black tabular-nums">
                                    {totalExactGroups}
                                </span>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowSafeBoxClearConfirm(true)}
                            data-testid="safe-box-config-clear-open"
                            className="btn-premium-secondary !h-8 !px-3 text-[9px] font-black uppercase tracking-widest"
                        >
                            Limpar Config. das Caixas
                        </button>
                    </div>

                    <div className="grid grid-cols-12 gap-4">
                        {EXACT_GROUP_CATEGORIES.map(category => {
                            const groups = exactGroupExclusions[category];
                            return (
                                <div
                                    key={category}
                                    data-testid={`exact-group-card-${category}`}
                                    className="col-span-12 md:col-span-6 xl:col-span-4 rounded-lg border border-white/5 bg-white/[0.02] p-3 space-y-3"
                                >
                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <h4 className="text-[10px] text-gray-300 font-black uppercase tracking-widest">
                                                {EXACT_GROUP_LABELS[category]}
                                            </h4>
                                            <span className="text-[9px] text-gray-600 font-bold tabular-nums">
                                                {groups.length} grupo{groups.length === 1 ? '' : 's'}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="flex items-center gap-1">
                                                <input
                                                    type="number"
                                                    min={1}
                                                    data-testid={`exact-group-history-count-${category}`}
                                                    value={exactGroupHistoryCounts[category]}
                                                    onChange={event => updateExactGroupHistoryCount(category, event.target.value)}
                                                    className="desktop-control h-[26px] w-[54px] px-2 text-center text-[10px] font-black tabular-nums"
                                                    title={`Quantidade de concursos anteriores para adicionar em ${EXACT_GROUP_LABELS[category]}`}
                                                />
                                                <span className="text-[8px] font-black uppercase tracking-widest text-gray-600">conc.</span>
                                            </div>
                                            <button
                                                onClick={() => applyExactGroupHistory(category)}
                                                disabled={historyLoading || noData}
                                                data-testid={`exact-group-history-apply-${category}`}
                                                className="h-[26px] rounded-md border border-brand-500/30 bg-brand-500/10 px-2 text-[8px] font-black uppercase tracking-widest text-brand-300 transition-colors hover:bg-brand-500/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                                                title={`Adicionar grupos dos concursos anteriores em ${EXACT_GROUP_LABELS[category]}`}
                                            >
                                                {historyLoading ? '...' : 'Puxar'}
                                            </button>
                                            {groups.length > 0 && (
                                                <button
                                                    onClick={() => clearExactGroups(category)}
                                                    className="text-[9px] text-gray-600 hover:text-red-400 font-black uppercase tracking-widest transition-colors"
                                                >
                                                    Limpar
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                data-testid={`exact-group-input-${category}`}
                                                value={exactGroupInputs[category]}
                                                onChange={event => updateExactGroupInput(category, event.target.value)}
                                                onKeyDown={event => event.key === 'Enter' && addExactGroup(category)}
                                                className={`desktop-control h-[36px] min-w-0 flex-1 font-mono text-brand-300 ${exactGroupErrors[category] ? 'border-red-500/50' : ''}`}
                                                placeholder={EXACT_GROUP_PLACEHOLDERS[category]}
                                            />
                                            <button
                                                onClick={() => addExactGroup(category)}
                                                data-testid={`exact-group-add-${category}`}
                                                className="btn-premium-primary h-[36px] !px-3 !py-0 text-[9px] shrink-0"
                                            >
                                                Adicionar grupo
                                            </button>
                                        </div>
                                        {exactGroupErrors[category] && (
                                            <p className="text-[10px] text-red-500 font-bold animate-fade-in">
                                                {exactGroupErrors[category]}
                                            </p>
                                        )}
                                    </div>

                                    <div className="min-h-[78px] max-h-[128px] overflow-y-auto rounded-lg border border-dashed border-white/5 bg-black/20 p-2 custom-scrollbar">
                                        {groups.length === 0 ? (
                                            <div className="h-full min-h-[58px] flex items-center justify-center text-[9px] text-gray-700 font-black uppercase tracking-widest text-center">
                                                Nenhum grupo cadastrado
                                            </div>
                                        ) : (
                                            <div className="space-y-2">
                                                {groups.map((group, index) => (
                                                    <div
                                                        key={`${category}-${formatExactGroup(group)}-${index}`}
                                                        data-testid={`exact-group-item-${category}`}
                                                        className="flex items-center justify-between gap-2 rounded-md border border-white/5 bg-white/[0.03] px-2 py-1.5 group"
                                                    >
                                                        <span className="min-w-0 truncate font-mono text-[11px] font-black text-brand-300">
                                                            {formatExactGroup(group)}
                                                        </span>
                                                        <button
                                                            onClick={() => removeExactGroup(category, index)}
                                                            aria-label={`Remover grupo ${formatExactGroup(group)} de ${EXACT_GROUP_LABELS[category]}`}
                                                            className="w-6 h-6 flex items-center justify-center rounded text-gray-600 hover:text-red-400 hover:bg-red-500/10 transition-colors font-black"
                                                        >
                                                            ×
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>

                {/* Extensão avançada de grupos */}
                <section className="animate-fade-in pt-2">
                    <div
                        data-testid="locked-group-engine-card"
                        className="relative overflow-hidden rounded-lg border border-cyan-300/10 bg-white/[0.018] p-4"
                    >
                        <div className="absolute inset-0 bg-black/5 backdrop-blur-[1px] pointer-events-none"></div>
                        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                            <div className="flex min-w-0 items-start gap-4">
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-300/10 text-cyan-200 shadow-[0_0_24px_rgba(103,232,249,0.08)]">
                                    <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M13 2L4 14h7l-1 8 10-13h-7l0-7z"></path>
                                    </svg>
                                </div>
                                <div className="min-w-0 space-y-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h4 className="text-sm font-black text-white uppercase tracking-widest">
                                            Motor Avançado de Processamento de Grupos
                                        </h4>
                                        <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-cyan-200">
                                            Extensão avançada
                                        </span>
                                    </div>
                                    <p className="max-w-3xl text-[12px] leading-relaxed text-gray-400">
                                        Otimize o processamento dos grupos de exclusão, com análise mais rápida, prévia de impacto e maior estabilidade em configurações pesadas.
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={openGroupEngineModal}
                                data-testid="locked-group-engine-details"
                                className="btn-premium-secondary h-[38px] shrink-0 !px-5 text-[10px] font-black uppercase tracking-widest"
                            >
                                Ver detalhes
                            </button>
                        </div>
                    </div>
                </section>

                {/* 05. Padrões de Linha e Coluna */}
                <section className="animate-fade-in border-t border-white/5 pt-6">
                    {(() => {
                        const activeMode = patternTab === 'column' ? colPatternMode : rowPatternMode;
                        const list = (activeMode === 'include' ? patternIncludes : patternExclusions)
                            .filter(p => p.type === patternTab);
                        const totalAll = patternExclusions.length + patternIncludes.length;

                        return (
                            <>
                                <div className="section-header">
                                    <div className="flex items-center gap-3">
                                        <h3 className="section-title">05. Padrões de Distribuição</h3>
                                        {totalAll > 0 && (
                                            <span className="px-2 py-0.5 rounded-full bg-brand-500/10 border border-brand-500/20 text-[9px] text-brand-400 font-black tabular-nums">
                                                {list.length}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex gap-4">
                                        {totalAll > 0 && (
                                            <button onClick={clearAllPatternExclusions} className="text-[9px] text-gray-500 hover:text-red-500 font-bold uppercase tracking-widest transition-colors">
                                                Limpar Todos
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="grid grid-cols-12 gap-6">
                                    {/* Control Column */}
                                    <div className="col-span-12 lg:col-span-5 space-y-4">
                            <div className="flex bg-white/5 rounded-lg p-1 border border-white/5">
                                {(['row', 'column'] as const).map(t => (
                                    <button key={t} onClick={() => { setPatternTab(t); setPatternError(''); }}
                                        className={`flex-1 py-1.5 text-[10px] uppercase font-black rounded-md transition-all ${patternTab === t ? 'bg-brand-500 text-white shadow-lg' : 'text-gray-500 hover:text-gray-400'}`}>
                                        {t === 'row' ? 'Padrão Linhas' : 'Padrão Colunas'}
                                    </button>
                                ))}
                            </div>

                            <div className="flex bg-white/5 rounded-lg p-0.5 border border-white/5 scale-90 mb-4 origin-left">
                                <button onClick={() => patternTab === 'column' ? setColPatternMode('exclude') : setRowPatternMode('exclude')}
                                    className={`flex-1 py-1 text-[9px] uppercase font-black rounded transition-all ${(patternTab === 'column' ? colPatternMode : rowPatternMode) === 'exclude' ? 'bg-red-500 text-white shadow-sm' : 'text-gray-600 hover:text-gray-500'}`}>
                                    Modo Excluir
                                </button>
                                <button onClick={() => patternTab === 'column' ? setColPatternMode('include') : setRowPatternMode('include')}
                                    className={`flex-1 py-1 text-[9px] uppercase font-black rounded transition-all ${(patternTab === 'column' ? colPatternMode : rowPatternMode) === 'include' ? 'bg-brand-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-500'}`}>
                                    Usar Somente
                                </button>
                            </div>

                            <div className="glass-card !bg-brand-500/5 border-dashed border-brand-500/20 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-[10px] text-brand-400 font-bold uppercase tracking-widest">Recorte Histórico</h4>
                                    <div className="flex items-center gap-2">
                                        <input type="number" value={historyPullCount} 
                                            min={1}
                                            onChange={e => setHistoryPullCount(Math.max(1, Number(e.target.value) || 1))}
                                            className="w-12 bg-black/40 border border-white/10 rounded px-1.5 py-0.5 text-[10px] font-bold text-brand-300 outline-none" 
                                        />
                                        <span className="text-[9px] text-gray-600 font-bold uppercase">CONC.</span>
                                    </div>
                                </div>
                                <button onClick={handleApplyHistory}
                                    disabled={historyLoading || noData}
                                    className="w-full py-2 bg-brand-500/10 hover:bg-brand-500/20 border border-brand-500/30 rounded text-[10px] text-brand-300 font-black uppercase transition-all disabled:cursor-not-allowed disabled:opacity-50">
                                    {historyLoading ? 'Puxando...' : 'Puxar e Excluir Padrões'}
                                </button>
                            </div>

                            <div className="space-y-3">
                                <label className="desktop-label">Inserir Padrão {patternTab === 'column' ? '(C1,C2,C3,C4,C5)' : '(L1,L2,L3,L4,L5)'}</label>
                                <div className="flex gap-2">
                                    <div className="relative flex-1">
                                        <input 
                                            type="text" 
                                            value={patternInput} 
                                            onChange={e => {
                                                const val = e.target.value.replace(/[^0-9]/g, '');
                                                const formatted = val.split('').slice(0, 5).join(',');
                                                setPatternInput(formatted);
                                                if (patternError) setPatternError('');
                                            }}
                                            onKeyDown={e => e.key === 'Enter' && addPatternExclusion()}
                                            className={`desktop-control w-full font-mono text-brand-300 ${patternError ? 'border-red-500/50' : ''}`} 
                                            placeholder="Ex: 43332" 
                                        />
                                        {patternError && <span className="absolute -bottom-4 left-0 text-[11px] text-red-500 font-bold animate-fade-in">{patternError}</span>}
                                    </div>
                                    <button onClick={addPatternExclusion}
                                        className="btn-premium-primary !px-4 !py-0 flex items-center justify-center text-[10px] h-[40px]">
                                        ADICIONAR
                                    </button>
                                </div>
                                <p className="text-[10px] text-gray-500 font-medium italic">A soma deve ser exatamente {K}. Ex: 4,3,3,3,2 (para 15 dezenas).</p>
                            </div>
                        </div>

                                    {/* List Column */}
                                    <div className="col-span-12 lg:col-span-7">
                                        <div className="glass-card !bg-black/20 border-dashed border-white/5 min-h-[140px] max-h-[180px] overflow-y-auto p-3 custom-scrollbar">
                                {list.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center opacity-25 py-8">
                                        <span className="text-2xl mb-2">📉</span>
                                        <p className="text-[10px] font-bold uppercase tracking-widest text-center">Nenhum padrão de {patternTab === 'column' ? 'coluna' : 'linha'} cadastrado</p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {list.map(p => (
                                            <div key={p.id} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/5 group hover:border-brand-500/40 transition-all hover:bg-white/[0.05]">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-2 h-2 rounded-full shadow-[0_0_8px] ${p.type === 'column' ? 'bg-blue-500 shadow-blue-500/50' : 'bg-emerald-500 shadow-emerald-500/50'}`}></div>
                                                    <div className="flex flex-col">
                                                        <span className="text-[8px] text-gray-500 font-black uppercase tracking-[0.1em]">{p.type === 'column' ? 'COLUNAS' : 'LINHAS'}</span>
                                                        <span className="text-[12px] font-mono text-brand-300 font-extrabold letter-spacing-tight">{p.pattern.join(',')}</span>
                                                    </div>
                                                </div>
                                                <button onClick={() => removePatternExclusion(p.id)}
                                                    className="w-7 h-7 flex items-center justify-center text-gray-600 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all opacity-0 group-hover:opacity-100 font-black text-lg">
                                                    ×
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                        </div>
                                    </div>
                                </div>
                            </>
                        );
                    })()}
                </section>

                {/* 06. Padrão Linha + Coluna */}
                <section className="animate-fade-in border-t border-white/5 pt-6" data-testid="combined-pattern-exclusion">
                    <div className="section-header">
                        <div className="flex items-center gap-3">
                            <h3 className="section-title">06. Padrão Linha + Coluna</h3>
                            {combinedPatternExclusions.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[9px] text-red-400 font-black tabular-nums">
                                    {combinedPatternExclusions.length}
                                </span>
                            )}
                        </div>
                        {combinedPatternExclusions.length > 0 && (
                            <button
                                onClick={clearCombinedPatternExclusions}
                                data-testid="combined-pattern-clear"
                                className="text-[9px] text-gray-500 hover:text-red-500 font-bold uppercase tracking-widest transition-colors"
                            >
                                Limpar
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-12 gap-6">
                        <div className="col-span-12 lg:col-span-5 space-y-4">
                            <div className="glass-card !bg-brand-500/5 border-dashed border-brand-500/20 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-[10px] text-brand-400 font-bold uppercase tracking-widest">Recorte Histórico</h4>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="number"
                                            min={1}
                                            value={combinedPatternHistoryCount}
                                            onChange={event => setCombinedPatternHistoryCount(Math.max(1, Math.trunc(Number(event.target.value) || 1)))}
                                            data-testid="combined-pattern-history-count"
                                            className="w-12 bg-black/40 border border-white/10 rounded px-1.5 py-0.5 text-[10px] font-bold text-brand-300 outline-none"
                                        />
                                        <span className="text-[9px] text-gray-600 font-bold uppercase">CONC.</span>
                                    </div>
                                </div>
                                <button
                                    onClick={applyCombinedPatternHistory}
                                    disabled={historyLoading || noData}
                                    data-testid="combined-pattern-history-apply"
                                    className="w-full py-2 bg-brand-500/10 hover:bg-brand-500/20 border border-brand-500/30 rounded text-[10px] text-brand-300 font-black uppercase transition-all disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {historyLoading ? 'Puxando...' : 'Puxar Combinações'}
                                </button>
                            </div>

                            <div className="space-y-3">
                                <label className="desktop-label">Inserir Combinação</label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <input
                                        type="text"
                                        value={combinedRowPatternInput}
                                        onChange={event => {
                                            setCombinedRowPatternInput(formatCombinedPatternInputText(event.target.value));
                                            if (combinedPatternError) setCombinedPatternError('');
                                        }}
                                        onKeyDown={event => event.key === 'Enter' && addCombinedPatternExclusion()}
                                        data-testid="combined-pattern-row-input"
                                        className={`desktop-control w-full font-mono text-brand-300 ${combinedPatternError ? 'border-red-500/50' : ''}`}
                                        placeholder="Linha: 3,3,3,3,3"
                                    />
                                    <input
                                        type="text"
                                        value={combinedColumnPatternInput}
                                        onChange={event => {
                                            setCombinedColumnPatternInput(formatCombinedPatternInputText(event.target.value));
                                            if (combinedPatternError) setCombinedPatternError('');
                                        }}
                                        onKeyDown={event => event.key === 'Enter' && addCombinedPatternExclusion()}
                                        data-testid="combined-pattern-column-input"
                                        className={`desktop-control w-full font-mono text-brand-300 ${combinedPatternError ? 'border-red-500/50' : ''}`}
                                        placeholder="Coluna: 2,2,4,4,3"
                                    />
                                </div>
                                <button
                                    onClick={addCombinedPatternExclusion}
                                    data-testid="combined-pattern-add"
                                    className="btn-premium-primary h-[36px] !px-4 !py-0 text-[9px]"
                                >
                                    Adicionar combinação
                                </button>
                                {combinedPatternError && (
                                    <p className="text-[10px] text-red-500 font-bold animate-fade-in">
                                        {combinedPatternError}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="col-span-12 lg:col-span-7">
                            <div className="glass-card !bg-black/20 border-dashed border-white/5 min-h-[160px] max-h-[220px] overflow-y-auto p-3 custom-scrollbar">
                                {combinedPatternExclusions.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center opacity-25 py-8">
                                        <p className="text-[10px] font-bold uppercase tracking-widest text-center">Nenhuma combinação Linha + Coluna cadastrada</p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {combinedPatternExclusions.map(item => (
                                            <div
                                                key={item.id}
                                                data-testid="combined-pattern-item"
                                                data-combined-key={toCombinedPatternKey(item.rowPattern, item.columnPattern)}
                                                className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/5 group hover:border-red-500/30 transition-all hover:bg-white/[0.05]"
                                            >
                                                <div className="min-w-0 flex flex-col gap-1">
                                                    <span className="text-[8px] text-gray-500 font-black uppercase tracking-[0.1em]">LINHA</span>
                                                    <span className="font-mono text-[12px] font-extrabold text-brand-300">{item.rowPattern.join(',')}</span>
                                                    <span className="text-[8px] text-gray-500 font-black uppercase tracking-[0.1em]">COLUNA</span>
                                                    <span className="font-mono text-[12px] font-extrabold text-brand-300">{item.columnPattern.join(',')}</span>
                                                </div>
                                                <button
                                                    onClick={() => removeCombinedPatternExclusion(item.id)}
                                                    aria-label={`Remover combinação Linha ${item.rowPattern.join(',')} Coluna ${item.columnPattern.join(',')}`}
                                                    data-testid="combined-pattern-remove"
                                                    className="w-7 h-7 flex items-center justify-center text-gray-600 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all opacity-0 group-hover:opacity-100 font-black text-lg"
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </section>

                {/* 07. Exclusão por Posição (Linha e Coluna) */}
                <section className="animate-fade-in border-t border-white/5 pt-6" data-testid="position-pattern-exclusion">
                    <div className="section-header">
                        <div className="flex items-center gap-3">
                            <h3 className="section-title">07. Exclusão por Posição</h3>
                            {positionPatternExclusions.length > 0 && (
                                <span data-testid="position-pattern-count" className="px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[9px] text-red-400 font-black tabular-nums">
                                    {positionPatternExclusions.length}
                                </span>
                            )}
                        </div>
                        {positionPatternExclusions.length > 0 && (
                            <button
                                onClick={clearPositionPatternExclusions}
                                data-testid="position-pattern-clear"
                                className="text-[9px] text-gray-500 hover:text-red-500 font-bold uppercase tracking-widest transition-colors"
                            >
                                Limpar
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-12 gap-6">
                        <div className="col-span-12 lg:col-span-5 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {([
                                    { kind: 'row' as const, title: 'Linha', prefix: 'L', mask: positionPatternRowMask },
                                    { kind: 'column' as const, title: 'Coluna', prefix: 'C', mask: positionPatternColumnMask },
                                ]).map(block => (
                                    <div key={block.kind} className="space-y-2">
                                        <h4 className="text-[11px] text-brand-400 font-bold italic">{block.title}</h4>
                                        <div className="rounded-lg bg-black/30 border border-white/5 p-2 space-y-1.5">
                                            <span className="block text-[8px] text-gray-500 font-black uppercase tracking-[0.1em]">Busca por posição</span>
                                            <div className="flex gap-1.5">
                                                {block.mask.map((active, index) => (
                                                    <button
                                                        key={index}
                                                        type="button"
                                                        onClick={() => togglePositionPatternMask(block.kind, index)}
                                                        aria-pressed={active}
                                                        aria-label={`${block.title} posição ${index + 1}`}
                                                        data-testid={`position-pattern-toggle-${block.kind}-${index + 1}`}
                                                        className={`flex-1 h-8 rounded-md border text-[10px] font-black transition-all ${active
                                                            ? 'bg-brand-500 border-brand-400 text-white shadow-[0_0_10px_rgba(59,130,246,0.35)]'
                                                            : 'bg-black/40 border-white/10 text-gray-500 hover:border-brand-500/40 hover:text-gray-300'}`}
                                                    >
                                                        {block.prefix}{index + 1}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="glass-card !bg-brand-500/5 border-dashed border-brand-500/20 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-[10px] text-brand-400 font-bold uppercase tracking-widest">Recorte Histórico</h4>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="number"
                                            min={1}
                                            value={positionPatternHistoryCount}
                                            onChange={event => setPositionPatternHistoryCount(Math.max(1, Math.trunc(Number(event.target.value) || 1)))}
                                            data-testid="position-pattern-history-count"
                                            className="w-16 bg-black/40 border border-white/10 rounded px-1.5 py-0.5 text-[10px] font-bold text-brand-300 outline-none"
                                        />
                                        <span className="text-[9px] text-gray-600 font-bold uppercase">CONC.</span>
                                    </div>
                                </div>
                                <button
                                    onClick={applyPositionPatternHistory}
                                    disabled={historyLoading || noData}
                                    data-testid="position-pattern-history-apply"
                                    className="w-full py-2 bg-brand-500/10 hover:bg-brand-500/20 border border-brand-500/30 rounded text-[10px] text-brand-300 font-black uppercase transition-all disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {historyLoading ? 'Puxando...' : 'Puxar Combinações'}
                                </button>
                                <p className="text-[9px] text-gray-500 leading-relaxed">
                                    Marque de 0 a 5 posições em Linha e/ou Coluna. Os padrões dessas posições nos concursos do recorte serão excluídos. Linha e Coluna marcadas juntas formam um único padrão.
                                </p>
                                {positionPatternError && (
                                    <p data-testid="position-pattern-error" className="text-[10px] text-red-500 font-bold animate-fade-in">
                                        {positionPatternError}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="col-span-12 lg:col-span-7">
                            <div className="glass-card !bg-black/20 border-dashed border-white/5 min-h-[160px] max-h-[260px] overflow-y-auto p-3 custom-scrollbar">
                                {positionPatternExclusions.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center opacity-25 py-8">
                                        <p className="text-[10px] font-bold uppercase tracking-widest text-center">Nenhuma exclusão por posição cadastrada</p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {positionPatternExclusions.map(item => {
                                            const hasRow = item.rowValues.some(value => value !== null);
                                            const hasColumn = item.columnValues.some(value => value !== null);
                                            return (
                                                <div
                                                    key={item.id}
                                                    data-testid="position-pattern-item"
                                                    data-position-key={toPositionPatternKey(item.rowValues, item.columnValues)}
                                                    className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/5 group hover:border-red-500/30 transition-all hover:bg-white/[0.05]"
                                                >
                                                    <div className="min-w-0 flex flex-col gap-1">
                                                        {hasRow && (
                                                            <>
                                                                <span className="text-[8px] text-gray-500 font-black uppercase tracking-[0.1em]">LINHA</span>
                                                                <span className="font-mono text-[12px] font-extrabold text-brand-300">{formatPositionPattern(item.rowValues)}</span>
                                                            </>
                                                        )}
                                                        {hasColumn && (
                                                            <>
                                                                <span className="text-[8px] text-gray-500 font-black uppercase tracking-[0.1em]">COLUNA</span>
                                                                <span className="font-mono text-[12px] font-extrabold text-brand-300">{formatPositionPattern(item.columnValues)}</span>
                                                            </>
                                                        )}
                                                    </div>
                                                    <button
                                                        onClick={() => removePositionPatternExclusion(item.id)}
                                                        aria-label={`Remover exclusão por posição ${toPositionPatternKey(item.rowValues, item.columnValues)}`}
                                                        data-testid="position-pattern-remove"
                                                        className="w-7 h-7 flex items-center justify-center text-gray-600 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all opacity-0 group-hover:opacity-100 font-black text-lg"
                                                    >
                                                        ×
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </section>

                {/* Painel de padrões no antigo espaço do Modo Inteligente/Radar Histórico */}
                <section className="animate-fade-in border-t border-white/5 pt-6">
                    <div className="section-header">
                        <div className="flex items-center gap-3">
                            <h3 className="section-title">Painel de Padrões</h3>
                            <span className="px-2 py-0.5 rounded-full bg-white/[0.03] border border-white/10 text-[9px] text-gray-500 font-black uppercase tracking-widest">
                                Dentro do Gerador
                            </span>
                        </div>
                    </div>

                    <div
                        data-testid="generator-pattern-panel"
                        className="relative overflow-hidden rounded-lg border border-brand-500/20 bg-white/[0.025] p-4 shadow-xl"
                    >
                        <div className="absolute inset-0 bg-black/10 pointer-events-none"></div>
                        <div className="relative space-y-4">
                            <div className="flex flex-col items-center gap-3 border-b border-white/5 pb-4 text-center">
                                <label
                                    data-testid="generator-pattern-toggle"
                                    className="inline-flex cursor-pointer items-center gap-3 rounded-full border border-white/10 bg-black/30 px-4 py-2"
                                >
                                    <input
                                        type="checkbox"
                                        checked={patternPanelEnabled}
                                        onChange={event => setPatternPanelEnabled(event.target.checked)}
                                        className="peer sr-only"
                                    />
                                    <span className={`relative h-5 w-10 rounded-full border transition-colors ${patternPanelEnabled ? 'border-brand-400/70 bg-brand-500/70' : 'border-white/10 bg-white/5'}`}>
                                        <span className={`absolute top-1 h-3 w-3 rounded-full transition-all ${patternPanelEnabled ? 'left-6 bg-white' : 'left-1 bg-gray-500'}`}></span>
                                    </span>
                                    <span className="text-[10px] font-black uppercase tracking-widest text-gray-300">
                                        {patternPanelEnabled ? 'Painel ligado' : 'Painel desligado'}
                                    </span>
                                </label>
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center justify-center gap-2">
                                        <h4 className="text-sm font-black uppercase tracking-widest text-white">
                                            Painel de Padrões
                                        </h4>
                                        <span className="rounded-full border border-brand-500/25 bg-brand-500/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-brand-300">
                                            1 clique para usar ou excluir
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {!patternPanelEnabled ? (
                                <div
                                    data-testid="generator-pattern-panel-disabled"
                                    className="rounded-lg border border-white/5 bg-black/25 px-4 py-10 text-center text-[11px] font-black uppercase tracking-widest text-gray-500"
                                >
                                    Painel de padrões desligado para preservar performance.
                                </div>
                            ) : (
                                <div className="grid gap-4 lg:grid-cols-2" data-testid="generator-pattern-tables">
                                    <GeneratorPatternTable
                                        kind="row"
                                        title="Padrões de Linha"
                                        rows={rowPatternPanelRows}
                                        rawCount={rowPatternRows.length}
                                        loading={rowPatternLoading}
                                        error={rowPatternError}
                                        noData={noData}
                                        untilContest={rowPatternUntil}
                                        minOccurrences={rowPatternMinOccurrences}
                                        maxOccurrences={rowPatternMaxOccurrences}
                                        positions={rowPatternPositions}
                                        search={rowPatternSearch}
                                        sequenceSearch={rowPatternSequenceSearch}
                                        sort={rowPatternSort}
                                        maxContest={maxContest}
                                        onUntilContestChange={value => updatePatternUntil('row', value)}
                                        onMinOccurrencesChange={setRowPatternMinOccurrences}
                                        onMaxOccurrencesChange={setRowPatternMaxOccurrences}
                                        onPositionsChange={setRowPatternPositions}
                                        onSearchChange={setRowPatternSearch}
                                        onSequenceSearchChange={setRowPatternSequenceSearch}
                                        onSortChange={setRowPatternSort}
                                        onApplyPattern={applyPatternFromPanel}
                                        onApplyAllPatterns={applyAllPatternsFromPanel}
                                    />
                                    <GeneratorPatternTable
                                        kind="column"
                                        title="Padrões de Coluna"
                                        rows={columnPatternPanelRows}
                                        rawCount={columnPatternRows.length}
                                        loading={columnPatternLoading}
                                        error={columnPatternError}
                                        noData={noData}
                                        untilContest={columnPatternUntil}
                                        minOccurrences={columnPatternMinOccurrences}
                                        maxOccurrences={columnPatternMaxOccurrences}
                                        positions={columnPatternPositions}
                                        search={columnPatternSearch}
                                        sequenceSearch={columnPatternSequenceSearch}
                                        sort={columnPatternSort}
                                        maxContest={maxContest}
                                        onUntilContestChange={value => updatePatternUntil('column', value)}
                                        onMinOccurrencesChange={setColumnPatternMinOccurrences}
                                        onMaxOccurrencesChange={setColumnPatternMaxOccurrences}
                                        onPositionsChange={setColumnPatternPositions}
                                        onSearchChange={setColumnPatternSearch}
                                        onSequenceSearchChange={setColumnPatternSequenceSearch}
                                        onSortChange={setColumnPatternSort}
                                        onApplyPattern={applyPatternFromPanel}
                                        onApplyAllPatterns={applyAllPatternsFromPanel}
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </section>

                {/* 06. Ação Final */}
                <section className="flex items-center justify-between pt-2">
                    <div className="flex items-center gap-8">
                        <label className="flex items-center gap-3 cursor-pointer group">
                            <div className="relative">
                                <input type="checkbox" checked={noRepeat} onChange={e => setNoRepeat(e.target.checked)}
                                    className="peer sr-only" />
                                <div className="w-10 h-5 bg-white/5 border border-white/10 rounded-full peer-checked:bg-brand-500 peer-checked:border-brand-500 transition-all"></div>
                                <div className="absolute top-1 left-1 w-3 h-3 bg-gray-500 rounded-full transition-all peer-checked:left-6 peer-checked:bg-white"></div>
                            </div>
                            <span className="text-[10px] text-gray-500 group-hover:text-gray-300 transition-colors uppercase font-black tracking-widest">Evitar Repetições</span>
                        </label>

                        <button onClick={() => setShowFilterGrids(!showFilterGrids)}
                            className="text-[9px] text-gray-600 hover:text-brand-400 font-black uppercase tracking-[0.3em] flex items-center gap-2 transition-colors border-b border-transparent hover:border-brand-500/30 pb-0.5">
                            {showFilterGrids ? '[-] Ocultar' : '[+] Mostrar'} Matriz de Filtros
                        </button>
                    </div>

                    <div className="flex gap-4">
                        {preview && (preview.totalCombinations > 10000 || (patternExclusions.length + patternIncludes.length) > 0) && (
                            <button onClick={handleMassGenerate} disabled={loading || noData}
                                className="btn-premium-secondary !px-6 flex items-center gap-2 hover:!bg-white/10">
                                <svg className="w-4 h-4 text-brand-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
                                <span className="text-[10px] font-black uppercase tracking-widest">Salvar Grande Lote (TXT)</span>
                            </button>
                        )}
                        <button onClick={handleGenerate} disabled={loading || noData}
                            className="btn-premium-primary min-w-[280px] shadow-2xl relative overflow-hidden group">
                            <div className="absolute inset-0 bg-white/10 translate-y-[100%] group-hover:translate-y-0 transition-transform duration-500"></div>
                            {loading ? (
                                <span className="animate-pulse">PROCESSANDO...</span>
                            ) : (
                                <div className="relative z-10 flex flex-col items-center">
                                    <span className="text-15px font-black tracking-tighter italic">GERAR JOGOS</span>
                                    <span className="text-[8px] opacity-70 font-bold tracking-[0.3em] mt-[-2px]">
                                        {maxJogos.toLocaleString()} APOSTAS VÁLIDAS
                                    </span>
                                </div>
                            )}
                        </button>
                    </div>
                </section>
            </div>

            {/* Results */}
            <div className="glass-card p-5 flex-1 flex flex-col min-h-[300px]">
                <div className="flex items-center justify-between mb-3 shrink-0">
                    <h3 className="text-sm font-semibold text-gray-300">
                        Resultados
                        {generatedTotalCount > 0 && (
                            <span className="text-brand-400 ml-2 font-bold">
                                {generatedTotalCount.toLocaleString('pt-BR')} jogo{generatedTotalCount !== 1 ? 's' : ''} gerado{generatedTotalCount !== 1 ? 's' : ''}
                            </span>
                        )}
                    </h3>
                    {games.length > 0 && (
                        <div className="flex gap-2">
                            <button onClick={handleClearResults} className="text-[10px] text-gray-500 hover:text-red-500 font-black uppercase tracking-widest px-3 transition-colors">
                                Limpar Resultados 🗑️
                            </button>
                            <button onClick={handleExport} className="btn-secondary text-xs px-4 py-1.5">
                                💾 Exportar TXT
                            </button>
                        </div>
                    )}
                </div>

                <div className="flex flex-1 gap-4 overflow-hidden">
                    <div
                        ref={resultsViewportRef}
                        onScroll={(e) => setResultsScrollTop(e.currentTarget.scrollTop)}
                        className="flex-1 overflow-auto min-h-0"
                    >
                        {games.length === 0 ? (
                            <div className="flex items-center justify-center h-full text-gray-600 text-sm">
                                {noData ? 'Importe concursos para começar' : 'Configure os parâmetros acima e clique em "Gerar Jogos"'}
                            </div>
                        ) : (
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-[#0f0f1a] z-10">
                                    <tr>
                                        <th className="text-left text-xs text-gray-500 py-2 px-3 w-16 font-medium">#</th>
                                        <th className="text-left text-xs text-gray-500 py-2 px-3 font-medium">Dezenas</th>
                                        <th className="text-left text-xs text-gray-500 py-2 px-3 w-32 font-medium">Score</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleResults.topPad > 0 && (
                                        <tr aria-hidden="true">
                                            <td colSpan={3} style={{ height: visibleResults.topPad }} />
                                        </tr>
                                    )}
                                    {games.slice(visibleResults.start, visibleResults.end).map((g, i) => (
                                        <tr key={g.key}
                                            className="border-t border-white/5 hover:bg-white/[0.05] transition-colors"
                                            style={{ height: rowHeight }}
                                        >
                                            <td className="py-2 px-3 text-gray-600 text-xs tabular-nums">
                                                {visibleResults.start + i + 1}
                                            </td>
                                            <td className="py-2 px-3 font-mono text-xs text-brand-300 tracking-wide">
                                                {g.key}
                                            </td>
                                            <td className="py-2 px-3 text-xs text-emerald-400 font-black tabular-nums">
                                                {typeof g.score === 'number' ? `Score: ${g.score}/100` : '-'}
                                            </td>
                                        </tr>
                                    ))}
                                    {visibleResults.bottomPad > 0 && (
                                        <tr aria-hidden="true">
                                            <td colSpan={3} style={{ height: visibleResults.bottomPad }} />
                                        </tr>
                                    )}
                                    {games.length > 5000 && (
                                        <tr>
                                            <td colSpan={3} className="py-4 text-center text-[10px] text-gray-500 italic">
                                                Exibindo primeiros 5.000 de {generatedTotalCount.toLocaleString('pt-BR')} resultados para manter fluidez. Use "Exportar" para salvar todos.
                                            </td>
                                        </tr>
                                    )}
                                    {generatedTotalCount > generatedDisplayLimit && (
                                        <tr>
                                            <td colSpan={3} className="py-3 text-center text-[10px] text-gray-500 italic">
                                                {generatedDisplayLimit.toLocaleString('pt-BR')} jogos ficaram carregados na tela; o contador acima mostra o total real.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            </div>

            {/* Filter Visualization Section */}
            {showFilterGrids && (
                <div className="premium-block mt-4 flex gap-6 animate-fade-in animate-premium-glow">
                    <div className="flex-1 space-y-2">
                        <h4 className="text-[9px] text-brand-400 font-bold uppercase tracking-widest text-center">Matriz de Fixas</h4>
                        <LotofacilGrid numbers={parseNumbers(fixas)} className="!bg-brand-500/5 !border-brand-500/10" />
                    </div>
                    <div className="flex-1 space-y-2">
                        <h4 className="text-[9px] text-red-400 font-bold uppercase tracking-widest text-center">Matriz de Excluídas (Total)</h4>
                        <LotofacilGrid numbers={allExcludedDozens} className="!bg-red-500/5 !border-red-500/10" />
                    </div>
                    <div className="flex-1 text-[11px] text-gray-500 flex flex-col justify-center border-l border-white/5 pl-6 gap-3">
                        <div className="flex items-start gap-2">
                            <span className="text-brand-500">💡</span>
                            <p>As fixas são dezenas que <strong className="text-gray-300">devem estar presentes</strong> em todos os jogos.</p>
                        </div>
                        <div className="flex items-start gap-2">
                            <span className="text-red-500">⚠️</span>
                            <p>O modo <strong className="text-gray-300">"Grupo"</strong> obriga o acerto exato da combinação na coluna para exclusão.</p>
                        </div>
                    </div>
                </div>
            )}

            {/* Mass Progress Overlay */}
            {massProgress && (
                (() => {
                    const progressTotal = Math.max(1, massProgress.total);
                    const progressPercent = Math.min(100, (massProgress.current / progressTotal) * 100);

                    return (
                        <div className="fixed inset-0 z-50 bg-[#0a0a14]/90 backdrop-blur-md flex items-center justify-center p-6">
                            <div className="premium-block max-w-md w-full border-brand-500/30 text-center space-y-6 !p-10 shadow-2xl">
                                <div className="space-y-1">
                                    <h3 className="text-xl font-black text-white uppercase tracking-tighter italic">Processando Jogos</h3>
                                    <p className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">Aguarde a finalização</p>
                                </div>
                                
                                <div className="space-y-2">
                                    <div className="text-5xl font-black text-brand-400 tabular-nums tracking-tighter">
                                        {progressPercent.toFixed(0)}%
                                    </div>
                                    <div className="text-[10px] text-gray-400 uppercase font-black tracking-[0.2em]">
                                        {massProgress.current.toLocaleString('pt-BR')} / {progressTotal.toLocaleString('pt-BR')} JOGOS
                                    </div>
                                </div>

                                <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden border border-white/10">
                                    <div
                                        className="h-full bg-gradient-to-r from-brand-600 to-indigo-500 transition-all duration-300 shadow-[0_0_20px_rgba(168,85,247,0.4)]"
                                        style={{ width: `${progressPercent}%` }}
                                    ></div>
                                </div>

                                <p className="text-[9px] text-gray-600 italic">Por favor, não feche o aplicativo até a conclusão.</p>
                            </div>
                        </div>
                    );
                })()
            )}

            {/* Notice Message */}
            {notice && (
                <div className={`fixed bottom-6 left-6 p-4 rounded-xl text-xs animate-fade-in shadow-2xl backdrop-blur-md z-40 max-w-sm ${
                    notice.tone === 'success'
                        ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                        : 'bg-brand-500/10 border border-brand-500/30 text-brand-300'
                }`}>
                    <div className="flex items-center gap-3">
                        <span className="text-lg">{notice.tone === 'success' ? '✓' : 'i'}</span>
                        <div>
                            <div className="font-black uppercase tracking-widest mb-0.5">{notice.title}</div>
                            <p className="text-gray-300 leading-relaxed font-medium">{notice.message}</p>
                        </div>
                    </div>
                </div>
            )}

            {/* Error Message */}
            {error && (
                <div className="fixed bottom-6 right-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs animate-fade-in shadow-2xl backdrop-blur-md z-40 max-w-sm">
                    <div className="flex items-center gap-3">
                        <span className="text-lg">⚠️</span>
                        <div>
                            <div className="font-black uppercase tracking-widest mb-0.5">Erro na Geração</div>
                            <p className="text-gray-400 leading-relaxed font-medium">{error}</p>
                        </div>
                    </div>
                </div>
            )}

            {showRadarModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a14]/90 p-6 backdrop-blur-md" data-testid="locked-radar-modal">
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="radar-modal-title"
                        className="premium-block max-h-[88vh] w-full max-w-2xl overflow-y-auto border-amber-400/20 !p-0 shadow-2xl custom-scrollbar"
                    >
                        <div className="border-b border-white/5 p-6">
                            <div className="flex items-start justify-between gap-4">
                                <div className="space-y-2">
                                    <div className="flex items-center gap-3">
                                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-400/20 bg-amber-400/10 text-amber-300">
                                            <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                                <rect x="4" y="11" width="16" height="9" rx="2"></rect>
                                                <path d="M8 11V8a4 4 0 0 1 8 0v3"></path>
                                            </svg>
                                        </div>
                                        <div>
                                            <h3 id="radar-modal-title" className="text-lg font-black text-white uppercase tracking-widest">
                                                Radar Histórico Avançado
                                            </h3>
                                            <span className="text-[9px] font-black uppercase tracking-widest text-amber-300">
                                                Bloqueado / Módulo avançado
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={closeRadarModal}
                                    aria-label="Fechar detalhes do Radar Histórico Avançado"
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-gray-500 transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300"
                                >
                                    ×
                                </button>
                            </div>
                        </div>

                        <div className="space-y-5 p-6">
                            <p className="text-sm leading-relaxed text-gray-300">
                                Este módulo permitirá cruzar configurações personalizadas com o histórico de concursos, mostrando quando determinada estratégia já aconteceu, frequência, atraso e concursos compatíveis.
                            </p>
                            <p className="text-sm leading-relaxed text-gray-400">
                                Com ele, será possível analisar cenários como pares e ímpares, dezenas na borda, números primos, sequências e intervalos entre dezenas, tudo dentro do próprio ColunaMix.
                            </p>

                            <div className="rounded-lg border border-white/5 bg-black/20 p-4">
                                <h4 className="mb-3 text-[10px] font-black uppercase tracking-widest text-gray-400">
                                    Recursos previstos
                                </h4>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {RADAR_HISTORICO_FEATURES.map(feature => (
                                        <div key={feature} className="flex items-start gap-2 rounded-md border border-white/5 bg-white/[0.025] px-3 py-2">
                                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300/70"></span>
                                            <span className="text-[11px] font-semibold leading-relaxed text-gray-300">{feature}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="rounded-lg border border-amber-400/15 bg-amber-400/5 px-4 py-3 text-[11px] font-bold text-amber-200/90">
                                Módulo avançado disponível para desenvolvimento futuro.
                            </div>

                            {radarContactNotice && (
                                <div
                                    data-testid="locked-radar-contact-message"
                                    className="rounded-lg border border-brand-500/20 bg-brand-500/10 px-4 py-3 text-[12px] font-semibold leading-relaxed text-brand-200"
                                >
                                    Para ativar este módulo, entre em contato com o desenvolvedor responsável pelo sistema.
                                </div>
                            )}
                        </div>

                        <div className="flex flex-col-reverse gap-3 border-t border-white/5 p-6 sm:flex-row sm:items-center sm:justify-end">
                            <button
                                type="button"
                                onClick={closeRadarModal}
                                className="btn-premium-secondary !px-5 text-[10px] font-black uppercase tracking-widest"
                            >
                                Fechar
                            </button>
                            <button
                                type="button"
                                onClick={() => setRadarContactNotice(true)}
                                data-testid="locked-radar-contact"
                                className="btn-premium-primary !px-5 text-[10px] font-black uppercase tracking-widest"
                            >
                                Entrar em contato com o desenvolvedor
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showGroupEngineModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a14]/90 p-6 backdrop-blur-md" data-testid="locked-group-engine-modal">
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="group-engine-modal-title"
                        className="premium-block max-h-[88vh] w-full max-w-2xl overflow-y-auto border-cyan-300/20 !p-0 shadow-2xl custom-scrollbar"
                    >
                        <div className="border-b border-white/5 p-6">
                            <div className="flex items-start justify-between gap-4">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-300/10 text-cyan-200">
                                        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M13 2L4 14h7l-1 8 10-13h-7l0-7z"></path>
                                        </svg>
                                    </div>
                                    <div>
                                        <h3 id="group-engine-modal-title" className="text-lg font-black text-white uppercase tracking-widest">
                                            Motor Avançado de Processamento de Grupos
                                        </h3>
                                        <span className="text-[9px] font-black uppercase tracking-widest text-cyan-200">
                                            Extensão avançada
                                        </span>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={closeGroupEngineModal}
                                    aria-label="Fechar detalhes do Motor Avançado de Processamento de Grupos"
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-gray-500 transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300"
                                >
                                    ×
                                </button>
                            </div>
                        </div>

                        <div className="space-y-5 p-6">
                            <p className="text-sm leading-relaxed text-gray-300">
                                Esta extensão melhora o desempenho e a análise dos grupos cadastrados, ajudando o sistema a processar configurações mais complexas com mais rapidez e segurança.
                            </p>
                            <p className="text-sm leading-relaxed text-gray-400">
                                Indicada para uso com muitos grupos, filtros combinados e análises mais pesadas dentro do ColunaMix.
                            </p>

                            <div className="rounded-lg border border-white/5 bg-black/20 p-4">
                                <h4 className="mb-3 text-[10px] font-black uppercase tracking-widest text-gray-400">
                                    Recursos previstos
                                </h4>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {ADVANCED_GROUP_ENGINE_FEATURES.map(feature => (
                                        <div key={feature} className="flex items-start gap-2 rounded-md border border-white/5 bg-white/[0.025] px-3 py-2">
                                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-200/70"></span>
                                            <span className="text-[11px] font-semibold leading-relaxed text-gray-300">{feature}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="rounded-lg border border-cyan-300/15 bg-cyan-300/5 px-4 py-3 text-[11px] font-bold text-cyan-100/90">
                                Extensão avançada disponível para ativação futura.
                            </div>

                            {groupEngineContactNotice && (
                                <div
                                    data-testid="locked-group-engine-contact-message"
                                    className="rounded-lg border border-brand-500/20 bg-brand-500/10 px-4 py-3 text-[12px] font-semibold leading-relaxed text-brand-200"
                                >
                                    Para ativar esta extensão, entre em contato com o desenvolvedor responsável pelo sistema.
                                </div>
                            )}
                        </div>

                        <div className="flex flex-col-reverse gap-3 border-t border-white/5 p-6 sm:flex-row sm:items-center sm:justify-end">
                            <button
                                type="button"
                                onClick={closeGroupEngineModal}
                                className="btn-premium-secondary !px-5 text-[10px] font-black uppercase tracking-widest"
                            >
                                Fechar
                            </button>
                            <button
                                type="button"
                                onClick={() => setGroupEngineContactNotice(true)}
                                data-testid="locked-group-engine-contact"
                                className="btn-premium-primary !px-5 text-[10px] font-black uppercase tracking-widest"
                            >
                                Entrar em contato com o desenvolvedor
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showSafeBoxClearConfirm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a14]/90 p-6 backdrop-blur-md" data-testid="safe-box-config-clear-modal">
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="safe-box-config-clear-title"
                        className="premium-block w-full max-w-lg border-brand-400/20 !p-0 shadow-2xl"
                    >
                        <div className="border-b border-white/5 p-6">
                            <h3 id="safe-box-config-clear-title" className="text-base font-black uppercase tracking-widest text-white">
                                Limpar configurações das caixas
                            </h3>
                        </div>
                        <div className="p-6">
                            <p className="text-sm leading-relaxed text-gray-300">
                                Limpar todas as configurações selecionadas?
                            </p>
                            <p className="mt-3 text-sm leading-relaxed text-gray-400">
                                Serão removidos grupos, padrões, dezenas fixas e regras de exclusão. Concurso inicial, concurso final, volume e configurações-base serão mantidos.
                            </p>
                        </div>
                        <div className="flex flex-col-reverse gap-3 border-t border-white/5 p-6 sm:flex-row sm:items-center sm:justify-end">
                            <button
                                type="button"
                                onClick={() => setShowSafeBoxClearConfirm(false)}
                                data-testid="safe-box-config-clear-cancel"
                                className="btn-premium-secondary !px-5 text-[10px] font-black uppercase tracking-widest"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={clearBoxConfigsPreservingNumbers}
                                data-testid="safe-box-config-clear-confirm"
                                className="btn-premium-primary !px-5 text-[10px] font-black uppercase tracking-widest"
                            >
                                Limpar configurações
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modals */}
            {pickingFor && (
                <GridPicker
                    title={`Selecionar ${pickingFor.type === 'fixas' ? 'Fixas' : 'Excluídas'}`}
                    selected={pickingFor.type === 'fixas' ? parseNumbers(fixas) : (exclusions.find(e => 'id' in pickingFor && e.id === pickingFor.id)?.values || [])}
                    onChange={(nums) => {
                        if (pickingFor.type === 'fixas') {
                            setFixas(nums.map(n => n.toString().padStart(2, '0')).join(','));
                        } else if ('id' in pickingFor) {
                            updateExclusion(pickingFor.id, { values: nums });
                        }
                    }}
                    onClose={() => setPickingFor(null)}
                />
            )}
        </div>
    );
}
