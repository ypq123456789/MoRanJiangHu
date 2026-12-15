import React from 'react';
import type { VariableStepEditorProps } from '../VariableStepEditor';
import type { VariableReviewActions } from '../../../../hooks/useGame/variableReviewActions';
import { lazyImportWithReload } from '../../../../utils/lazyImportWithReload';
import LogViewer from '../LogViewer';
import {
    接口设置结构, 提示词结构, ThemePreset, 视觉设置结构, 节日结构, 聊天记录结构,
    游戏设置结构, 记忆配置结构, 记忆系统结构, NPC结构, TavernCommand, OpeningConfig, 剧情系统结构, 叙事状态结构
} from '../../../../types';

const ApiSettings = React.lazy(() => lazyImportWithReload('mobile-settings-api', () => import('../ApiSettings')));
const ImageGenerationSettings = React.lazy(() => lazyImportWithReload('mobile-settings-image-generation', () => import('../ImageGenerationSettings')));
const PromptManager = React.lazy(() => lazyImportWithReload('mobile-settings-prompt-manager', () => import('../PromptManager')));
const StorageManager = React.lazy(() => lazyImportWithReload('mobile-settings-storage-manager', () => import('../StorageManager')));
const ThemeSettings = React.lazy(() => lazyImportWithReload('mobile-settings-theme', () => import('../ThemeSettings')));
const VisualSettings = React.lazy(() => lazyImportWithReload('mobile-settings-visual', () => import('../VisualSettings')));
const WorldSettings = React.lazy(() => lazyImportWithReload('mobile-settings-world', () => import('../WorldSettings')));
const GameSettings = React.lazy(() => lazyImportWithReload('mobile-settings-game', () => import('../GameSettings')));
const RealitySettings = React.lazy(() => lazyImportWithReload('mobile-settings-reality', () => import('../RealitySettings')));
const TavernPresetSettings = React.lazy(() => lazyImportWithReload('mobile-settings-tavern-preset', () => import('../TavernPresetSettings')));
const MemorySettings = React.lazy(() => lazyImportWithReload('mobile-settings-memory', () => import('../MemorySettings')));
const HistoryViewer = React.lazy(() => lazyImportWithReload('mobile-settings-history-viewer', () => import('../HistoryViewer')));
const ContextViewer = React.lazy(() => lazyImportWithReload('mobile-settings-context-viewer', () => import('../ContextViewer')));
const WorkflowGraphSettings = React.lazy(() => lazyImportWithReload('mobile-settings-workflow-graph', () => import('../WorkflowGraphSettings')));
const RecallModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-recall-model', () => import('../RecallModelSettings')));
const MemorySummaryModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-memory-summary-model', () => import('../MemorySummaryModelSettings')));
const MemoryRefineModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-memory-refine-model', () => import('../MemoryRefineModelSettings')));
const MapModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-map-model', () => import('../MapModelSettings')));
const PolishModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-polish-model', () => import('../PolishModelSettings')));
const RoleChatModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-role-chat-model', () => import('../RoleChatModelSettings')));
const WorldEvolutionModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-world-evolution-model', () => import('../WorldEvolutionModelSettings')));
const VariableModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-variable-model', () => import('../VariableModelSettings')));
const PlanningModelSettings = React.lazy(() => lazyImportWithReload('mobile-settings-planning-model', () => import('../PlanningModelSettings')));
const IndependentApiGptModeSettings = React.lazy(() => lazyImportWithReload('mobile-settings-independent-api-gpt-mode', () => import('../IndependentApiGptModeSettings')));
const NovelDecompositionApiSettings = React.lazy(() => lazyImportWithReload('mobile-settings-novel-decomposition-api', () => import('../NovelDecompositionApiSettings')));
const CurrentNovelDecompositionInjectionSettings = React.lazy(() => lazyImportWithReload('mobile-settings-novel-decomposition-runtime', () => import('../CurrentNovelDecompositionInjectionSettings')));
const MusicSettings = React.lazy(() => lazyImportWithReload('mobile-settings-music', () => import('../MusicSettings')));
const NpcManager = React.lazy(() => lazyImportWithReload('mobile-settings-npc-manager', () => import('../NpcManager')));
const VariableManager = React.lazy(() => lazyImportWithReload('mobile-settings-variable-manager', () => import('../VariableManager')));

type SettingsTab = 'api' | 'workflow_graph' | 'image_generation' | 'recall' | 'memory_summary_model' | 'memory_refine_model' | 'map_model' | 'polish' | 'role_chat' | 'world_evolution' | 'variable_model' | 'planning_model' | 'independent_api_gpt' | 'novel_decomposition' | 'novel_decomposition_runtime' | 'prompt' | 'storage' | 'theme' | 'visual' | 'world' | 'game' | 'reality' | 'tavern_preset' | 'memory' | 'history' | 'context' | 'logs' | 'music' | 'npc_management' | 'variable_manager';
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
    apiConfig: 接口设置结构;
    visualConfig: 视觉设置结构;
    gameConfig?: 游戏设置结构;
    memoryConfig?: 记忆配置结构;
    prompts: 提示词结构[];
    festivals: 节日结构[];
    currentTheme: ThemePreset;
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
    onSaveApi: (config: 接口设置结构) => void;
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

const MobileSettingsModal: React.FC<Props> = ({
    activeTab, onTabChange, onClose,
    variableReviewActions, variableReviewRevision, builtinPromptEntries, onSaveBuiltinPromptEntries,
    apiConfig, visualConfig, gameConfig, memoryConfig, prompts, festivals, currentTheme, history, memorySystem, socialList, runtimeState, gameInitialTime, currentGameTime, journeyDayCount, currentStory, openingConfig, contextSnapshot, 当前叙事平静值 = null,
    onSaveApi, onSaveVisual, onSaveGame, onSaveMemory, onDeleteMemory, onRefineMemories, onRegenerateMapFromMemory, onCreateNpc, onSaveNpc, onDeleteNpc, onRestoreNpcBackup, onStartNpcMemorySummary, npcMemorySummaryQueueLength = 0, npcMemorySummaryError = '', onUploadNpcImage, onReplaceVariableSection, onApplyVariableCommand, onRepairGameInitialTime, onUpdatePrompts, onUpdateFestivals, onThemeChange,
    onReturnToHome, isHome, returnHomeSaving = false, requestConfirm
}) => {
    const tabItems = [
        // 「接口」是玩家最先要配、也最常回来改的入口（填 API / 换模型），放最前面免得横滑半天才找到
        { id: 'api', label: '接口' },
        { id: 'workflow_graph', label: '流程' },
        { id: 'image_generation', label: '文生图' },
        { id: 'game', label: '游戏' },
        { id: 'reality', label: '真实' },
        { id: 'tavern_preset', label: '酒馆' },
        { id: 'world', label: '世界' },
        { id: 'memory', label: '记忆' },
        { id: 'visual', label: '视觉' },
        { id: 'npc_management', label: 'NPC' },
        { id: 'variable_manager', label: '变量' },
        { id: 'music', label: '音乐' },
        { id: 'history', label: '历史' },
        { id: 'context', label: '上下文' },
        { id: 'logs', label: '日志' },
        { id: 'recall', label: '回忆' },
        { id: 'memory_summary_model', label: '总结' },
        { id: 'memory_refine_model', label: '精炼' },
        { id: 'map_model', label: '地图' },
        { id: 'polish', label: '优化' },
        { id: 'role_chat', label: '对话' },
        { id: 'world_evolution', label: '演变' },
        { id: 'variable_model', label: '变量生成' },
        { id: 'planning_model', label: '规划' },
        { id: 'independent_api_gpt', label: '独立GPT' },
        { id: 'novel_decomposition', label: '拆分接口' },
        { id: 'novel_decomposition_runtime', label: '拆分注入' },
        { id: 'prompt', label: '提示词' },
        { id: 'theme', label: '风格' },
        { id: 'storage', label: '存储' }
    ] as const;
    // 「上下文」是排查提示词 / 额外提示词来源的唯一入口，必须始终可见；
    // 只有偏调试性质的「互动历史」才随研发 / 诊断模式显隐。
    const visibleTabItems = tabItems.filter((item) => item.id !== 'history'
        || (gameConfig as any)?.启用研发诊断模式 === true).slice();
    React.useEffect(() => {
        if (!visibleTabItems.some((item) => item.id === activeTab)) {
            onTabChange('game');
        }
    }, [activeTab, onTabChange, visibleTabItems]);

    const 设置加载占位 = (
        <div className="flex min-h-[220px] items-center justify-center rounded-xl border border-wuxia-gold/20 bg-[#f3ead4]/95 text-xs tracking-[0.18em] text-amber-900 shadow-inner">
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
        <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-[220] flex items-center justify-center p-0 sm:p-4 md:hidden animate-fadeIn">
            <div className="w-full h-full sm:h-[90vh] bg-[#0b0b0c]/95 border-0 sm:border border-wuxia-gold/30 rounded-none sm:rounded-2xl overflow-hidden shadow-[0_0_80px_rgba(0,0,0,0.9)] flex flex-col">
                <div className="shrink-0 px-4 py-3 border-b border-gray-800/70 bg-black/35">
                    <div className="flex items-center justify-between">
                        <div>
                            <div className="text-wuxia-gold font-serif font-bold tracking-[0.28em] text-sm" style={{ fontFamily: 'var(--ui-页面标题-font-family, inherit)', fontSize: 'var(--ui-页面标题-font-size, 22px)' }}>设 定</div>
                            <div className="text-[10px] text-gray-500 mt-1">移动端面板</div>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => onTabChange('logs')}
                                className="px-2.5 py-1 text-[10px] rounded border border-wuxia-cyan/50 text-wuxia-cyan bg-wuxia-cyan/10"
                            >
                                上报日志
                            </button>
                            {!isHome && onReturnToHome && (
                                <button
                                    onClick={onReturnToHome}
                                    disabled={returnHomeSaving}
                                    className="px-2.5 py-1 text-[10px] rounded border border-red-900/60 text-red-400 bg-red-900/10 disabled:cursor-wait disabled:opacity-70"
                                >
                                    {returnHomeSaving ? '保存中' : '返回'}
                                </button>
                            )}
                            <button
                                onClick={onClose}
                                className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-700 bg-black/50 text-gray-300"
                                title="关闭"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>
                    </div>
                    <div className="mt-3 overflow-x-auto no-scrollbar">
                        <div className="flex items-center gap-2 min-w-max">
                            {visibleTabItems.map(item => (
                                <button
                                    key={`mobile-tab-${item.id}`}
                                    onClick={() => onTabChange(item.id as any)}
                                    ref={(el) => {
                                        // 当前激活的胶囊自动滚进横向可视区：从别的页面（如流程图「去配置」）跳到靠后的 tab 时不再藏在屏幕外。
                                        // 只滚容器内部的横向滚动轴（inline: 'nearest' + block: 'nearest'），不带动整页。
                                        if (el && activeTab === item.id && typeof el.scrollIntoView === 'function') {
                                            el.scrollIntoView({ inline: 'nearest', block: 'nearest' });
                                        }
                                    }}
                                    className={`px-3 py-1.5 rounded-full text-[11px] border transition-colors ${
                                        activeTab === item.id
                                            ? 'border-wuxia-gold bg-wuxia-gold/12 text-wuxia-gold'
                                            : 'border-gray-800 text-gray-500 bg-black/40'
                                    }`}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 bg-ink-wash/5">
                    <React.Suspense fallback={设置加载占位}>
                        {renderTabContent()}
                    </React.Suspense>
                </div>
            </div>
        </div>
    );
};

export default MobileSettingsModal;
