import React, { useEffect } from 'react';

export type InteractionHubTab = 'role_chat' | 'trade' | 'clash';

interface Props {
    open: boolean;
    tab: InteractionHubTab;
    onTabChange: (tab: InteractionHubTab) => void;
    onClose: () => void;
    /** 各入口是否启用（被设置关闭的插件不显示选项卡）。 */
    available: { role_chat: boolean; trade: boolean; clash: boolean };
    /** 各入口的暂存条数，显示在选项卡角标上。 */
    pendingCounts?: Partial<Record<InteractionHubTab, number>>;
    /** 只渲染当前选项卡对应的面板，由父组件决定各面板的懒加载与 props。 */
    children: (activeTab: InteractionHubTab) => React.ReactNode;
}

export const INTERACTION_HUB_TAB_ORDER: InteractionHubTab[] = ['role_chat', 'trade', 'clash'];

const TAB_META: Record<InteractionHubTab, { label: string; hint: string; tone: string }> = {
    role_chat: { label: '角色对话', hint: '与在场角色场外私聊或群聊，暂存后随下次行动注入', tone: 'text-amber-200' },
    trade: { label: '情境交易', hint: '仅限与在场非敌对角色或交易场所交易，暂存后随下次行动注入', tone: 'text-emerald-300' },
    clash: { label: '战术交锋', hint: '明牌对照攻守机变与变招博弈，战果暂存后随下次行动注入', tone: 'text-rose-300' }
};

const BADGE_CLASS: Record<InteractionHubTab, string> = {
    role_chat: 'bg-amber-300',
    trade: 'bg-emerald-400',
    clash: 'bg-rose-400'
};

/**
 * 互动中枢：把「角色对话 / 情境交易 / 战术交锋」收进一个界面，顶部选项卡切换。
 * 只负责外框与选项卡；各面板以 embedded 形式作为 children 传入，关闭语义由各面板自行保留。
 */
const InteractionHubModal: React.FC<Props> = ({ open, tab, onTabChange, onClose, available, pendingCounts = {}, children }) => {
    const tabs = INTERACTION_HUB_TAB_ORDER.filter((id) => available[id] !== false);
    const activeTab = tabs.includes(tab) ? tab : undefined;

    // 当前选项卡被设置关闭时回退到第一个可用项。
    useEffect(() => {
        if (!open) return;
        if (tabs.length > 0 && !tabs.includes(tab)) onTabChange(tabs[0]);
    }, [open, tab, tabs, onTabChange]);

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-[230] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
            <div role="dialog" aria-label="互动" className="w-full max-w-5xl h-[88vh] rounded-2xl border border-wuxia-gold/35 bg-ink-black/95 shadow-[0_20px_60px_rgba(0,0,0,0.75)] overflow-hidden flex flex-col">
                <div role="tablist" aria-label="互动类型" className="px-3 py-2.5 border-b border-gray-800 bg-black/50 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                        {tabs.map((id) => {
                            const meta = TAB_META[id];
                            const selected = id === tab;
                            const pending = pendingCounts[id] || 0;
                            return (
                                <button
                                    key={id}
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    aria-controls="interaction-hub-panel"
                                    onClick={() => { if (!selected) onTabChange(id); }}
                                    title={meta.hint}
                                    className={`relative px-3.5 py-1.5 rounded-md text-xs border transition-colors ${meta.tone} ${selected ? 'border-wuxia-gold bg-wuxia-gold/20 font-bold' : 'border-gray-700 hover:border-gray-500'}`}
                                >
                                    {meta.label}
                                    {pending > 0 && (
                                        <span className={`ml-1 min-w-[14px] h-[14px] px-1 rounded-full text-black text-[9px] font-bold leading-[14px] text-center inline-block ${BADGE_CLASS[id]}`}>
                                            {pending}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <span className="hidden sm:inline text-[11px] text-gray-500">切换选项卡不会丢失暂存</span>
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3 py-1.5 text-xs rounded border border-gray-700 text-gray-300 hover:text-white"
                        >
                            关闭
                        </button>
                    </div>
                </div>
                <div
                    id="interaction-hub-panel"
                    role="tabpanel"
                    aria-label={activeTab ? TAB_META[activeTab].label : '互动'}
                    className="flex-1 min-h-0 flex flex-col"
                >
                    {activeTab ? children(activeTab) : (
                        <div className="p-6 text-center text-xs text-gray-400">所有互动入口都已在设置中关闭。</div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default InteractionHubModal;
