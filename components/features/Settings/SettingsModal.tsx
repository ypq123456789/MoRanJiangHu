
import React from 'react';
import type { VariableStepEditorProps } from './VariableStepEditor';
import type { VariableReviewActions } from '../../../hooks/useGame/variableReviewActions';
import { OrnateBorder } from '../../ui/decorations/OrnateBorder';
import { lazyImportWithReload } from '../../../utils/lazyImportWithReload';
import LogViewer from './LogViewer';
import { 设置导航分组, 展平设置项, 读取收起组, 折叠存储键, type SettingsTab } from './settingsNav';
import { 
    接口设置结构, 提示词结构, ThemePreset, 视觉设置结构, 节日结构, 聊天记录结构,
    游戏设置结构, 记忆配置结构, 记忆系统结构, NPC结构, TavernCommand, OpeningConfig, 剧情系统结构, 叙事状态结构
} from '../../../types';

const ApiSettings = React.lazy(() => lazyImportWithReload('settings-api', () => import('./ApiSettings')));
const ImageGenerationSettings = React.lazy(() => lazyImportWithReload('settings-image-generation', () => import('./ImageGenerationSettings')));
const PromptManager = React.lazy(() => lazyImportWithReload('settings-prompt-manager', () => import('./PromptManager')));
const StorageManager = React.lazy(() => lazyImportWithReload('settings-storage-manager', () => import('./StorageManager')));
const ThemeSettings = React.lazy(() => lazyImportWithReload('settings-theme', () => import('./ThemeSettings')));
const VisualSettings = React.lazy(() => lazyImportWithReload('settings-visual', () => import('./VisualSettings')));
const WorldSettings = React.lazy(() => lazyImportWithReload('settings-world', () => import('./WorldSettings')));
const GameSettings = React.lazy(() => lazyImportWithReload('settings-game', () => import('./GameSettings')));
const RealitySettings = React.lazy(() => lazyImportWithReload('settings-reality', () => import('./RealitySettings')));
const TavernPresetSettings = React.lazy(() => lazyImportWithReload('settings-tavern-preset', () => import('./TavernPresetSettings')));
const MemorySettings = React.lazy(() => lazyImportWithReload('settings-memory', () => import('./MemorySettings')));
const HistoryViewer = React.lazy(() => lazyImportWithReload('settings-history-viewer', () => import('./HistoryViewer')));
const ContextViewer = React.lazy(() => lazyImportWithReload('settings-context-viewer', () => import('./ContextViewer')));
const WorkflowGraphSettings = React.lazy(() => lazyImportWithReload('settings-workflow-graph', () => import('./WorkflowGraphSettings')));
const RecallModelSettings = React.lazy(() => lazyImportWithReload('settings-recall-model', () => import('./RecallModelSettings')));
const MemorySummaryModelSettings = React.lazy(() => lazyImportWithReload('settings-memory-summary-model', () => import('./MemorySummaryModelSettings')));
const MemoryRefineModelSettings = React.lazy(() => lazyImportWithReload('settings-memory-refine-model', () => import('./MemoryRefineModelSettings')));
const MapModelSettings = React.lazy(() => lazyImportWithReload('settings-map-model', () => import('./MapModelSettings')));
const PolishModelSettings = React.lazy(() => lazyImportWithReload('settings-polish-model', () => import('./PolishModelSettings')));
const RoleChatModelSettings = React.lazy(() => lazyImportWithReload('settings-role-chat-model', () => import('./RoleChatModelSettings')));
const WorldEvolutionModelSettings = React.lazy(() => lazyImportWithReload('settings-world-evolution-model', () => import('./WorldEvolutionModelSettings')));
const VariableModelSettings = React.lazy(() => lazyImportWithReload('settings-variable-model', () => import('./VariableModelSettings')));
const PlanningModelSettings = React.lazy(() => lazyImportWithReload('settings-planning-model', () => import('./PlanningModelSettings')));
const IndependentApiGptModeSettings = React.lazy(() => lazyImportWithReload('settings-independent-api-gpt-mode', () => import('./IndependentApiGptModeSettings')));
const NovelDecompositionApiSettings = React.lazy(() => lazyImportWithReload('settings-novel-decomposition-api', () => import('./NovelDecompositionApiSettings')));
const CurrentNovelDecompositionInjectionSettings = React.lazy(() => lazyImportWithReload('settings-novel-decomposition-runtime', () => import('./CurrentNovelDecompositionInjectionSettings')));
const MusicSettings = React.lazy(() => lazyImportWithReload('settings-music', () => import('./MusicSettings')));
const NpcManager = React.lazy(() => lazyImportWithReload('settings-npc-manager', () => import('./NpcManager')));
const VariableManager = React.lazy(() => lazyImportWithReload('settings-variable-manager', () => import('./VariableManager')));

// 设置页签的联合类型统一放在 settingsNav.ts，桌面端与手机端共用一份，避免两处漂移。
// 这里重新导出，保持既有引用（`import type { SettingsTab } from './SettingsModal'`）可用。
export type { SettingsTab };
type RuntimeStateSections = Record<'角色' | '环境' | '社交' | '世界' | '战斗' | '剧情' | '剧情规划' | '女主剧情规划' | '玩家门派' | '任务列表' | '约定列表' | '记忆系统', unknown>;
type 游戏初始时间修复结果 = { ok: boolean; message: string; value?: string };

type ContextSection = {
    id: string;
    title: string;
    category: string;
    order: number;
    content: string;
    uploadTokens?: number;
};

type ContextSnapshot = {
    sections: ContextSection[];
    fullText: string;
    uploadTokens?: number;
    runtimePromptStates?: Record<string, {
        当前启用: boolean;
        原始启用: boolean;
        受运行时接管: boolean;
        运行时注入: boolean;
    }>;
};

interface Props extends VariableStepEditorProps {
    activeTab: SettingsTab;
    onTabChange: (tab: SettingsTab) => void;
    onClose: () => void;
    
    // Config Props
    apiConfig: 接口设置结构;
    visualConfig: 视觉设置结构;
    gameConfig?: 游戏设置结构; 
    memoryConfig?: 记忆配置结构; 
    prompts: 提示词结构[];
    festivals: 节日结构[];
    currentTheme: ThemePreset;
    
    // Data Props
    history: 聊天记录结构[]; 
    memorySystem?: 记忆系统结构;
    socialList: NPC结构[];
    runtimeState: RuntimeStateSections;
    gameInitialTime?: string;
    currentGameTime?: string;
    journeyDayCount?: number;
    currentStory?: 剧情系统结构;
    openingConfig?: OpeningConfig;
    contextSnapshot?: ContextSnapshot;
    当前叙事平静值?: 叙事状态结构 | null;

    // Actions
    onSaveApi: (config: 接口设置结构) => void | Promise<void>;
    onSaveVisual: (config: 视觉设置结构) => void;
    onSaveGame?: (config: 游戏设置结构) => void; 
    onSaveMemory?: (config: 记忆配置结构) => void;
    onDeleteMemory?: (round: number) => void;
    onRefineMemories?: (rounds: number[]) => Promise<boolean | void>;
    onRegenerateMapFromMemory?: (onDelta: (delta: string) => void) => Promise<{ ok: boolean; message: string }>;
    onCreateNpc: (seed?: Partial<NPC结构>) => NPC结构 | void;
    onSaveNpc: (npcId: string, npc: NPC结构) => void;
    onDeleteNpc: (npcId: string) => void;
    onRestoreNpcBackup?: (socialList: NPC结构[]) => void;
    onStartNpcMemorySummary?: (npcId: string) => void;
    npcMemorySummaryQueueLength?: number;
    npcMemorySummaryError?: string;
    onUploadNpcImage: (npcId: string, slot: '头像' | '立绘' | '背景' | '胸部' | '小穴' | '屁穴' | '肉棒', payload: { dataUrl: string; fileName?: string }) => Promise<unknown> | unknown;
    onReplaceVariableSection: (section: keyof RuntimeStateSections, value: unknown) => void;
    onApplyVariableCommand: (command: TavernCommand) => void;
    variableReviewActions?: VariableReviewActions;
    variableReviewRevision?: unknown;
    onRepairGameInitialTime?: (nextTime: string) => 游戏初始时间修复结果 | Promise<游戏初始时间修复结果>;
    
    onUpdatePrompts: (prompts: 提示词结构[]) => void;
    onUpdateFestivals: (festivals: 节日结构[]) => void;
    onThemeChange: (theme: ThemePreset) => void;
    
    onReturnToHome?: () => void;
    isHome?: boolean;
    returnHomeSaving?: boolean;
    requestConfirm?: (options: { title?: string; message: string; confirmText?: string; cancelText?: string; danger?: boolean }) => Promise<boolean>;
}

const SettingsModal: React.FC<Props> = ({ 
    activeTab, onTabChange, onClose,
    variableReviewActions, variableReviewRevision, builtinPromptEntries, onSaveBuiltinPromptEntries,
    apiConfig, visualConfig, gameConfig, memoryConfig, prompts, festivals, currentTheme, history, memorySystem, socialList, runtimeState, gameInitialTime, currentGameTime, journeyDayCount, currentStory, openingConfig, contextSnapshot, 当前叙事平静值 = null,
    onSaveApi, onSaveVisual, onSaveGame, onSaveMemory, onDeleteMemory, onRefineMemories, onRegenerateMapFromMemory, onCreateNpc, onSaveNpc, onDeleteNpc, onRestoreNpcBackup, onStartNpcMemorySummary, npcMemorySummaryQueueLength = 0, npcMemorySummaryError = '', onUploadNpcImage, onReplaceVariableSection, onApplyVariableCommand, onRepairGameInitialTime, onUpdatePrompts, onUpdateFestivals, onThemeChange,
    onReturnToHome, isHome, returnHomeSaving = false, requestConfirm
}) => {
    // 30 项的分组定义在 ./settingsNav，桌面端与手机端共用一份，避免两处各长各的。
    // 这里只按分组展开成平铺列表，逐项 id / label 与改前完全一致。
    const tabItems = React.useMemo(() => 展平设置项(), []);
    // 「上下文」是排查提示词 / 额外提示词来源的唯一入口，必须始终可见；
    // 只有偏调试性质的「互动历史」才随研发 / 诊断模式显隐。
    const 研发诊断开启 = (gameConfig as any)?.启用研发诊断模式 === true;
    const 项可见 = React.useCallback(
        (id: SettingsTab) => id !== 'history' || 研发诊断开启,
        [研发诊断开启],
    );
    const visibleTabItems = React.useMemo(
        () => tabItems.filter((item) => 项可见(item.id)),
        [tabItems, 项可见],
    );
    React.useEffect(() => {
        if (!visibleTabItems.some((item) => item.id === activeTab)) {
            onTabChange('game');
        }
    }, [activeTab, onTabChange, visibleTabItems]);

    // ── 分组导航的折叠状态 ────────────────────────────────────────────
    // 默认五组全收：用户 2026-11-21 拍板，首屏就要一屏看全五个组标题。
    // 手风琴式：点一组只展开这一组，其余收起；再点收起。
    // 当前页所在的组点标题时不收起自己，只收其他组，避免当前页被藏起来。
    //
    const 组ID列表 = React.useMemo(() => 设置导航分组.map((组) => 组.id), []);
    const [收起组, set收起组] = React.useState<string[]>(读取收起组);
    const 持久化收起组 = React.useCallback((下一个: string[]) => {
        set收起组(下一个);
        try {
            window.localStorage.setItem(折叠存储键, JSON.stringify(下一个));
        } catch {
            // 存不下就只在本次会话里生效，不影响使用
        }
    }, []);
    const 当前页所在组 = React.useMemo(() => {
        const 命中 = 设置导航分组.find((组) => 组.items.some((item) => item.id === activeTab)
            || (组.sub?.items.some((item) => item.id === activeTab) ?? false));
        return 命中?.id ?? '';
    }, [activeTab]);
    const 切换组 = React.useCallback((组ID: string) => {
        // 展开这一组、其余组全收。只重置「组 id」，
        // 其余键（抽屉 id，例如 model:sub）原样保留，抽屉状态由它自己管。
        // 注意：不能只用 组ID列表 拼新数组——那会把抽屉键从列表里抹掉，
        // 而「不在列表里 = 展开」，等于强行把抽屉铺开、并丢掉用户手动收起的状态。
        const 非组键 = 收起组.filter((id) => !组ID列表.includes(id));
        const 只留这组 = [...组ID列表.filter((id) => id !== 组ID), ...非组键];
        if (组ID === 当前页所在组) {
            // 当前页在本组：不许把它收起，只把其他组收起来
            持久化收起组(只留这组);
            return;
        }
        if (收起组.includes(组ID)) {
            // 原来是收着的 → 展开它
            持久化收起组(只留这组);
            return;
        }
        // 原来是展开的 → 收起它（同样不动抽屉键）
        持久化收起组([...收起组, 组ID]);
    }, [组ID列表, 收起组, 当前页所在组, 持久化收起组]);
    const 切换抽屉 = React.useCallback((抽屉ID: string) => {
        const 下一个 = 收起组.includes(抽屉ID)
            ? 收起组.filter((id) => id !== 抽屉ID)
            : [...收起组, 抽屉ID];
        持久化收起组(下一个);
    }, [收起组, 持久化收起组]);

    const 设置加载占位 = (
        <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-wuxia-gold/20 bg-[#f3ead4]/95 text-sm tracking-[0.2em] text-amber-900 shadow-inner">
            设置载入中…
        </div>
    );

    const renderTabContent = () => {
        if (activeTab === 'api') return <ApiSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'workflow_graph') return <WorkflowGraphSettings settings={apiConfig} onSave={onSaveApi} onNavigate={(tab) => onTabChange(tab as SettingsTab)} />;
        if (activeTab === 'image_generation') return <ImageGenerationSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'recall') return <RecallModelSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'memory_summary_model') return <MemorySummaryModelSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'memory_refine_model') return <MemoryRefineModelSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'map_model') return <MapModelSettings settings={apiConfig} onSave={onSaveApi} onRegenerateMapFromMemory={onRegenerateMapFromMemory} />;
        if (activeTab === 'polish') return <PolishModelSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'role_chat') return <RoleChatModelSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'world_evolution') return <WorldEvolutionModelSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'variable_model') return <VariableModelSettings
            settings={apiConfig} onSave={onSaveApi} requestConfirm={requestConfirm}
            builtinPromptEntries={builtinPromptEntries} onSaveBuiltinPromptEntries={onSaveBuiltinPromptEntries}
        />;
        if (activeTab === 'planning_model') return <PlanningModelSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'independent_api_gpt' && gameConfig && onSaveGame) return <IndependentApiGptModeSettings settings={gameConfig} onSave={onSaveGame} />;
        if (activeTab === 'novel_decomposition') return <NovelDecompositionApiSettings settings={apiConfig} onSave={onSaveApi} />;
        if (activeTab === 'novel_decomposition_runtime') {
            return (
                <CurrentNovelDecompositionInjectionSettings
                    settings={apiConfig}
                    story={currentStory}
                    openingConfig={openingConfig}
                    playerName={typeof (runtimeState?.角色 as any)?.姓名 === 'string' ? (runtimeState.角色 as any).姓名 : ''}
                />
            );
        }
        if (activeTab === 'prompt') return <PromptManager prompts={prompts} onUpdate={onUpdatePrompts} requestConfirm={requestConfirm} runtimePromptStates={contextSnapshot?.runtimePromptStates} />;
        if (activeTab === 'world') return <WorldSettings festivals={festivals || []} openingConfig={openingConfig} onUpdate={onUpdateFestivals} requestConfirm={requestConfirm} />;
        if (activeTab === 'theme') return <ThemeSettings currentTheme={currentTheme} onThemeChange={onThemeChange} />;
        if (activeTab === 'visual') return <VisualSettings settings={visualConfig} onSave={onSaveVisual} />;
        if (activeTab === 'npc_management') {
            return (
                <NpcManager
                    socialList={socialList}
                    memoryConfig={memoryConfig}
                    onStartNpcMemorySummary={onStartNpcMemorySummary}
                    npcMemorySummaryQueueLength={npcMemorySummaryQueueLength}
                    npcMemorySummaryError={npcMemorySummaryError}
                    onCreateNpc={onCreateNpc}
                    onSaveNpc={onSaveNpc}
                    onDeleteNpc={onDeleteNpc}
                    onRestoreNpcBackup={onRestoreNpcBackup}
                    onUploadNpcImage={onUploadNpcImage}
                />
            );
        }
        if (activeTab === 'variable_manager') {
            return (
                <VariableManager
                    runtimeState={runtimeState}
                    openingConfig={openingConfig}
                    onReplaceSection={onReplaceVariableSection}
                    onApplyCommand={onApplyVariableCommand}
                    variableReviewActions={variableReviewActions}
                    variableReviewRevision={variableReviewRevision}
                />
            );
        }
        if (activeTab === 'music') return <MusicSettings />;
        if (activeTab === 'storage') return <StorageManager requestConfirm={requestConfirm} />;
        if (activeTab === 'history') return <HistoryViewer history={history} memorySystem={memorySystem} onDeleteMemory={onDeleteMemory} onRefineMemories={onRefineMemories} />;
        if (activeTab === 'logs') return <LogViewer />;
        if (activeTab === 'context' && contextSnapshot) {
            return (
                <ContextViewer
                    snapshot={contextSnapshot}
                    memoryConfig={memoryConfig}
                    onSaveMemory={onSaveMemory}
                />
            );
        }
        if (activeTab === 'context') {
            return (
                <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-wuxia-gold/10 bg-black/20 text-sm tracking-[0.2em] text-wuxia-gold/70">
                    上下文计算中…
                </div>
            );
        }
        if (activeTab === 'game' && gameConfig && onSaveGame) return <GameSettings settings={gameConfig} onSave={onSaveGame} gameInitialTime={gameInitialTime} currentGameTime={currentGameTime} journeyDayCount={journeyDayCount} onRepairGameInitialTime={onRepairGameInitialTime} requestConfirm={requestConfirm} 当前性别比例={(runtimeState?.世界 as any)?.性别比例} 叙事平静值配置预设={openingConfig?.modeRuntimeProfile?.叙事平静值配置 ?? null} 当前叙事平静值={当前叙事平静值} />;
        if (activeTab === 'reality' && gameConfig && onSaveGame) return <RealitySettings settings={gameConfig} onSave={onSaveGame} />;
        if (activeTab === 'tavern_preset' && gameConfig && onSaveGame) return <TavernPresetSettings settings={gameConfig} onSave={onSaveGame} apiConfig={apiConfig} onSaveApi={onSaveApi} />;
        if (activeTab === 'memory' && memoryConfig && onSaveMemory) return <MemorySettings settings={memoryConfig} onSave={onSaveMemory} />;
        return null;
    };

    return (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[200] overflow-y-auto animate-fadeIn">
            <div className="min-h-full w-full flex items-start md:items-center justify-center p-0 md:p-4">
                <OrnateBorder className="w-full h-[100dvh] md:max-w-7xl md:h-[85vh] md:max-h-[90vh] flex shadow-[0_0_80px_rgba(0,0,0,0.9)] p-0 overflow-hidden backdrop-blur-md rounded-none md:rounded-2xl">
                    <div className="flex w-full h-full min-h-0">
                    {/* Sidebar */}
                    <div className="hidden md:flex w-[220px] lg:w-[236px] bg-black/40 border-r border-wuxia-gold/10 flex-col pt-9 relative z-10 min-h-0">
                        <h2 className="text-xl text-wuxia-gold font-serif font-black px-5 mb-6 italic" style={{ fontFamily: 'var(--ui-页面标题-font-family, inherit)', fontSize: 'var(--ui-页面标题-font-size, 28px)' }}>设置</h2>
                        <div className="flex-1 overflow-y-auto custom-scrollbar px-3 pb-2">
                            {设置导航分组.map((组) => {
                                const 组收起 = 收起组.includes(组.id);
                                const 组内可见项 = 组.items.filter((item) => 项可见(item.id));
                                const 抽屉可见项 = (组.sub?.items ?? []).filter((item) => 项可见(item.id));
                                // 一个可见项都没有的组（例如只剩「互动历史」且研发模式关闭）直接不显示
                                if (组内可见项.length === 0 && 抽屉可见项.length === 0) return null;
                                const 抽屉收起 = 组.sub ? 收起组.includes(组.sub.id) : true;
                                return (
                                    <div key={组.id} className="mt-2.5 first:mt-1">
                                        {/* 组标题：点一下只展开这一组，其余收起 */}
                                        <button
                                            type="button"
                                            onClick={() => 切换组(组.id)}
                                            aria-expanded={!组收起}
                                            className="group flex h-6 w-full items-center justify-between border-b border-white/10 text-[12px] font-bold tracking-[1.2px] text-[#b9a889] transition-colors hover:text-wuxia-gold [html[data-theme='day']_&]:border-[#d8c9a6] [html[data-theme='day']_&]:text-[#6d5a33] [html[data-theme='day']_&]:hover:text-[#4a3410]"
                                        >
                                            <span className="pl-[14px]">{组.title}</span>
                                            <span aria-hidden="true" className="pr-0.5 text-[11px] opacity-70">
                                                {组收起 ? '▸' : '▾'}
                                            </span>
                                        </button>

                                        {!组收起 && (
                                            <div className="pt-0.5">
                                                {组内可见项.map((item) => (
                                                    <button
                                                        key={item.id}
                                                        type="button"
                                                        onClick={() => onTabChange(item.id as any)}
                                                        className={`h-[34px] w-full border-l-[3px] pl-[11px] text-left text-[13px] leading-[34px] tracking-[1px] transition-colors ${
                                                            activeTab === item.id
                                                                ? 'border-wuxia-gold font-bold text-wuxia-gold'
                                                                : 'border-transparent settings-nav-item-idle'
                                                        }`}
                                                    >
                                                        {item.label}
                                                    </button>
                                                ))}

                                                {/* 「各环节独立模型」抽屉：默认收起，点它自己展开/收起，不影响整组 */}
                                                {组.sub && 抽屉可见项.length > 0 && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => 切换抽屉(组.sub!.id)}
                                                            aria-expanded={!抽屉收起}
                                                            className="flex h-8 w-full items-center justify-between border border-white/10 bg-white/5 pl-[14px] pr-1.5 text-[12px] tracking-[0.6px] text-[#c9bb9c] transition-colors hover:text-wuxia-gold [html[data-theme='day']_&]:border-[#e0d2b0] [html[data-theme='day']_&]:bg-[#f5eeda] [html[data-theme='day']_&]:text-[#6d5a33] [html[data-theme='day']_&]:hover:text-[#4a3410]"
                                                        >
                                                            <span>{组.sub.title}</span>
                                                            <span className="text-[10px] opacity-80">
                                                                {抽屉收起 ? '▸' : '▾'} {抽屉可见项.length}
                                                            </span>
                                                        </button>
                                                        {!抽屉收起 && 抽屉可见项.map((item) => (
                                                            <button
                                                                key={item.id}
                                                                type="button"
                                                                onClick={() => onTabChange(item.id as any)}
                                                                className={`h-[34px] w-full border-l-[3px] pl-[23px] text-left text-[13px] leading-[34px] tracking-[1px] transition-colors ${
                                                                    activeTab === item.id
                                                                        ? 'border-wuxia-gold font-bold text-wuxia-gold'
                                                                        : 'border-transparent settings-nav-item-idle'
                                                                }`}
                                                            >
                                                                {item.label}
                                                            </button>
                                                        ))}
                                                    </>
                                                )}

                                                {组.note && !研发诊断开启 && (
                                                    <div className="py-1 pl-[26px] text-[10px] text-gray-600 [html[data-theme='day']_&]:text-[#8a7f66]">
                                                        {组.note}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Footer Actions */}
                        <div className="p-4 border-t border-gray-800/50 space-y-3 bg-black/20">
                            {!isHome && onReturnToHome && (
                                <button 
                                    onClick={onReturnToHome}
                                    disabled={returnHomeSaving}
                                    className="w-full py-3 border border-red-900/50 text-red-500 hover:bg-red-900/10 hover:text-red-400 hover:border-red-500 text-xs tracking-[0.2em] transition-all flex items-center justify-center gap-2 group disabled:cursor-wait disabled:opacity-70"
                                >
                                    {returnHomeSaving ? (
                                        <span className="h-4 w-4 animate-spin rounded-full border border-red-400/35 border-t-red-400" aria-hidden="true" />
                                    ) : (
                                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 group-hover:-translate-x-1 transition-transform">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
                                        </svg>
                                    )}
                                    {returnHomeSaving ? '正在保存存档中' : '返回首页'}
                                </button>
                            )}
                            
                            <button 
                                onClick={onClose}
                                className="w-full py-3 bg-wuxia-gold text-black font-bold text-xs tracking-[0.2em] hover:bg-white transition-colors shadow-lg"
                            >
                                关闭设置
                            </button>
                        </div>
                    </div>

                    {/* Mobile Header */}
                    <div className="md:hidden w-full h-full flex flex-col min-h-0">
                        <div className="shrink-0 border-b border-wuxia-gold/20 bg-black/60">
                            <div className="px-4 py-3 flex items-center justify-between">
                                <h2 className="text-lg text-wuxia-gold font-serif font-black tracking-wider" style={{ fontFamily: 'var(--ui-页面标题-font-family, inherit)', fontSize: 'var(--ui-页面标题-font-size, 24px)' }}>设置</h2>
                                <div className="flex items-center gap-2">
                                    {!isHome && onReturnToHome && (
                                        <button
                                            onClick={onReturnToHome}
                                            disabled={returnHomeSaving}
                                            className="px-2 py-1 text-[10px] border border-red-900/60 text-red-400 rounded disabled:cursor-wait disabled:opacity-70"
                                        >
                                            {returnHomeSaving ? '保存中' : '返回'}
                                        </button>
                                    )}
                                    <button
                                        onClick={onClose}
                                        className="px-2 py-1 text-[10px] border border-wuxia-gold/50 text-wuxia-gold rounded"
                                    >
                                        关闭
                                    </button>
                                </div>
                            </div>
                            <div className="px-2 pb-2 overflow-x-auto no-scrollbar">
                                <div className="flex gap-2 min-w-max">
                                    {tabItems.map(item => (
                                        <button
                                            key={`m-${item.id}`}
                                            onClick={() => onTabChange(item.id as any)}
                                            className={`px-3 py-1.5 rounded border text-xs whitespace-nowrap transition-colors ${
                                                activeTab === item.id
                                                    ? 'border-wuxia-gold bg-wuxia-gold/10 text-wuxia-gold'
                                                    : 'border-gray-700 text-gray-400'
                                            }`}
                                        >
                                            {item.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-h-0 p-4 overflow-y-auto relative z-10 custom-scrollbar">
                            <React.Suspense fallback={设置加载占位}>
                                {renderTabContent()}
                            </React.Suspense>
                        </div>
                    </div>

                    {/* Desktop Content */}
                    <div className="hidden md:block flex-1 min-h-0 p-8 overflow-y-auto relative z-10 custom-scrollbar">
                        <React.Suspense fallback={设置加载占位}>
                            {renderTabContent()}
                        </React.Suspense>
                    </div>
                    </div>
                </OrnateBorder>
            </div>
        </div>
    );
};

export default SettingsModal;
