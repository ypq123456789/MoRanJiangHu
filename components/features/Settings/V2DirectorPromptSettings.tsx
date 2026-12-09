import React, { useEffect, useId, useState } from 'react';
import type { 导演提示词配置结构, 游戏设置结构 } from '../../../types';
import { 默认V2开局叙事要求, 默认V2后续回合叙事要求, 规范化导演提示词配置 } from '../../../prompts/runtime/storyV2Narrative';

const promptFields = ['开局叙事要求', '后续回合叙事要求'] as const;
type PromptField = typeof promptFields[number];
type FieldDraft = { saved: string | undefined; value: string | undefined; conflict: boolean };
type PromptDrafts = Record<PromptField, FieldDraft>;

const createDrafts = (raw: unknown): PromptDrafts => {
    const config = 规范化导演提示词配置(raw);
    return {
        开局叙事要求: { saved: config?.开局叙事要求, value: config?.开局叙事要求, conflict: false },
        后续回合叙事要求: { saved: config?.后续回合叙事要求, value: config?.后续回合叙事要求, conflict: false }
    };
};

/** 草稿独立于整页 form：其他即时保存操作只携带已保存值。 */
export const useV2DirectorPromptDrafts = (settings: 游戏设置结构) => {
    const [drafts, setDrafts] = useState(() => createDrafts(settings.导演提示词配置));
    useEffect(() => {
        const incoming = 规范化导演提示词配置(settings.导演提示词配置);
        setDrafts(previous => {
            let changed = false;
            const next = { ...previous };
            for (const field of promptFields) {
                const current = previous[field];
                const saved = incoming?.[field];
                if (saved === current.saved) continue;
                changed = true;
                next[field] = current.value === current.saved || current.value === saved
                    ? { saved, value: saved, conflict: false }
                    : { saved, value: current.value, conflict: true };
            }
            return changed ? next : previous;
        });
    }, [settings]);

    const dirty = promptFields.some(field => drafts[field].value !== drafts[field].saved);
    useEffect(() => {
        if (!dirty) return;
        const warnBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', warnBeforeUnload);
        return () => window.removeEventListener('beforeunload', warnBeforeUnload);
    }, [dirty]);

    const configFrom = (key: 'saved' | 'value') => 规范化导演提示词配置(Object.fromEntries(
        promptFields.map(field => [field, drafts[field][key]])
    ));
    const update = (field: PromptField, value: string | undefined) => setDrafts(previous => ({
        ...previous,
        [field]: { ...previous[field], value, conflict: value === previous[field].saved ? false : previous[field].conflict }
    }));
    const markApplied = (config: 导演提示词配置结构 | undefined) => setDrafts(createDrafts(config));
    const discardField = (field: PromptField) => setDrafts(previous => ({
        ...previous,
        [field]: { ...previous[field], value: previous[field].saved, conflict: false }
    }));

    return { drafts, dirty, update, discardField, markApplied, savedConfig: configFrom('saved'), draftConfig: configFrom('value') };
};

type Props = {
    editor: ReturnType<typeof useV2DirectorPromptDrafts>;
    enabled: boolean;
    onApply: () => void;
};

const fieldDetails = {
    开局叙事要求: { label: '开局叙事提示词', description: '仅用于第 0 回合。', defaultText: 默认V2开局叙事要求 },
    后续回合叙事要求: { label: '后续回合叙事提示词', description: '用于第 1 回合及以后的剧情。', defaultText: 默认V2后续回合叙事要求 }
};
const describeValue = (value: string | undefined) => value === undefined ? '内置默认' : value.trim() ? '自定义' : '自定义（明确留空）';

const V2DirectorPromptSettings: React.FC<Props> = ({ editor, enabled, onApply }) => {
    const [expanded, setExpanded] = useState(false);
    // 桌面与移动面板可能同时挂载，标签与折叠控件必须指向各自的实例。
    const editorId = useId();
    return (
        <section className="v2-director-prompts min-w-0 rounded-md border border-wuxia-gold/25 p-3" aria-label="导演叙事提示词设置">
            <button type="button" className="flex w-full items-center justify-between gap-3 text-left text-sm font-bold text-wuxia-gold" aria-expanded={expanded} aria-controls={editorId} onClick={() => setExpanded(value => !value)}>
                <span>导演叙事提示词</span><span aria-hidden="true">{expanded ? '收起 −' : '展开 +'}</span>
            </button>
            {!enabled && <p className="mt-2 text-xs text-gray-300">当前未使用：导演引擎已关闭，已保存配置会保留，重新开启后继续使用。</p>}
            {editor.dirty && <p role="status" className="v2-director-prompt-notice mt-2 rounded border border-amber-400/40 bg-amber-950/20 p-2 text-xs text-amber-200">提示词有未应用的修改。请点击“应用提示词”或“保存设定”；离开或关闭设置会放弃未应用的草稿。切换其他开关不会应用这些草稿。</p>}
            {expanded && <div id={editorId} className="mt-3 min-w-0 space-y-4">
                <p className="text-xs leading-relaxed text-gray-300">开局设置用于新游戏的第一幕及重新生成的开局；后续回合设置用于之后生成的剧情。应用后从下一次请求生效。自定义文本仅作为本阶段的额外叙事要求，不会改写或删除原版固定提示词、导演简报与 COT。留空表示不额外添加该项，恢复默认会移除本阶段自定义内容。编辑框中的内置默认内容仅供参考，未修改时不会重复添加。关闭或离开设置前，请应用需要保留的修改。</p>
                {promptFields.map(field => {
                    const details = fieldDetails[field];
                    const draft = editor.drafts[field];
                    const changed = draft.saved !== draft.value;
                    const id = `${editorId}-${field === '开局叙事要求' ? 'opening' : 'main'}`;
                    return <div key={field} className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <label htmlFor={id} className="text-sm font-bold text-gray-200">{details.label}</label>
                            <button type="button" aria-label={`恢复默认${details.label}`} className="v2-director-prompt-button rounded border border-wuxia-gold/35 px-2 py-1 text-xs text-wuxia-gold hover:bg-wuxia-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-wuxia-gold" onClick={() => editor.update(field, undefined)}>恢复默认</button>
                        </div>
                        <p id={`${id}-description`} className="text-xs text-gray-400">{details.description} 当前使用：{describeValue(draft.saved)}{changed ? `；草稿：${describeValue(draft.value)}（待应用）` : ''}。</p>
                        <textarea id={id} aria-describedby={`${id}-description`} value={draft.value ?? details.defaultText} rows={8} onChange={event => editor.update(field, event.target.value)} className="v2-director-prompt-input custom-scrollbar block w-full min-w-0 resize-y rounded-md border border-wuxia-gold/35 bg-black/30 p-3 text-sm leading-relaxed text-gray-100 outline-none focus:border-wuxia-gold" spellCheck={false} />
                        {draft.conflict && <div role="alert" className="v2-director-prompt-notice space-y-2 rounded border border-amber-400/40 bg-amber-950/20 p-2 text-xs text-amber-200">
                            <p>{details.label}的已保存内容已在其他位置更新。当前保留了你的草稿；应用会覆盖该项最新内容。</p>
                            <button type="button" className="underline underline-offset-2" onClick={() => editor.discardField(field)}>使用最新已保存的{details.label}</button>
                        </div>}
                    </div>;
                })}
                <button type="button" className="v2-director-prompt-button w-full rounded-md border border-wuxia-gold px-4 py-2 text-sm font-bold text-wuxia-gold hover:bg-wuxia-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-wuxia-gold md:w-auto" onClick={onApply}>应用提示词</button>
            </div>}
        </section>
    );
};

export default V2DirectorPromptSettings;
