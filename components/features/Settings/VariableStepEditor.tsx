import React, { useMemo, useState } from 'react';
import type { 内置提示词条目结构 } from '../../../types';
import { 规范化内置提示词列表 } from '../../../utils/builtinPrompts';
import { getVariableStepPrompt, variableStepTemplates } from '../../../prompts/runtime/variableSteps';

export interface VariableStepEditorProps {
    builtinPromptEntries?: 内置提示词条目结构[];
    onSaveBuiltinPromptEntries?: (entries: 内置提示词条目结构[]) => Promise<void> | void;
    requestConfirm?: (options: { title?: string; message: string; confirmText?: string; cancelText?: string; danger?: boolean }) => Promise<boolean>;
}

const templates = new Map(variableStepTemplates.map(template => [template.slot, template]));
const button = 'rounded border border-gray-500 px-3 py-1.5 disabled:opacity-50';

const VariableStepEditor: React.FC<VariableStepEditorProps> = ({ builtinPromptEntries, onSaveBuiltinPromptEntries, requestConfirm }) => {
    const entries = useMemo(() => 规范化内置提示词列表(builtinPromptEntries), [builtinPromptEntries]);
    const [slot, setSlot] = useState(variableStepTemplates[0].slot);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const template = templates.get(slot)!;
    const entry = entries.find(item => item.槽位ID === slot)!;
    const draft = drafts[slot] ?? entry.内容;
    const preview = [
        getVariableStepPrompt(entries, 'shared', template.opening),
        template.id !== 'shared' && getVariableStepPrompt(entries, template.id, template.opening)
    ].filter(Boolean).join('\n\n');

    const save = async (action: 'save' | 'reset' | 'reset-all') => {
        if (!onSaveBuiltinPromptEntries || busy) return;
        const all = action === 'reset-all';
        setBusy(true);
        setMessage('');
        try {
            if (action !== 'save') {
                const message = all ? '恢复全部 15 项分步模板？这会清除分步自定义内容及草稿，不影响旧单步模板。' : `恢复「${template.title}」的默认内容并清除本项草稿？`;
                const confirmed = requestConfirm ? await requestConfirm({ message, danger: true, confirmText: '恢复默认' }) : window.confirm(message);
                if (!confirmed) return;
            }
            await onSaveBuiltinPromptEntries(entries.map(item => {
                const target = templates.get(item.槽位ID);
                if (!target || (!all && item.槽位ID !== slot)) return item;
                return { ...item, 启用: action === 'save', 内容: action === 'save' ? draft : target.content, 更新时间: Date.now() };
            }));
            setDrafts(prev => {
                const next = { ...prev };
                delete next[slot];
                return all ? {} : next;
            });
            setMessage(action === 'save' ? '已保存并启用本项。' : '已恢复默认。');
        } catch {
            setMessage('模板保存失败，请重试。');
        } finally {
            setBusy(false);
        }
    };

    return (
        <details className="space-y-2 text-xs leading-5 text-gray-300">
            <summary className="cursor-pointer font-bold">编辑分步提示词（开局 / 回合 / 共享）</summary>
            <p>仅并发、串行使用。保存本项会立即启用，不用再保存接口设置。导入导出及旧单步模板请到「世界书 → 内置提示词 → 变量生成」。</p>
            <fieldset disabled={busy || !onSaveBuiltinPromptEntries} className="min-w-0 space-y-2">
                <select aria-label="分步模板" className="w-full rounded border border-gray-500 bg-black/50 p-2 text-gray-300" value={slot}
                    onChange={event => { setSlot(event.target.value); setMessage(''); }}>
                    {variableStepTemplates.map(item => <option key={item.slot} value={item.slot}>{item.title}{drafts[item.slot] !== undefined ? ' *' : ''}</option>)}
                </select>
                <textarea aria-label="分步模板内容" rows={6} value={draft} className="w-full rounded border border-gray-500 bg-black/30 p-2 text-gray-300"
                    onChange={event => { setDrafts({ ...drafts, [slot]: event.target.value }); setMessage(''); }} />
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={button} disabled={!draft.trim()} onClick={() => save('save')}>保存并启用本项</button>
                    <button type="button" className={button} onClick={() => save('reset')}>恢复本项默认</button>
                    <button type="button" className={button} onClick={() => save('reset-all')}>恢复全部分步模板</button>
                </div>
            </fieldset>
            <p role="status">{message || (drafts[slot] !== undefined ? '* 草稿未保存' : '')}</p>
            <details>
                <summary className="cursor-pointer">当前生效模板预览（本项：{entry.启用 && entry.内容.trim() ? '自定义' : '默认'}）</summary>
                <p>生效规则共 {preview.length} 字{template.id !== 'shared' ? '（含共享规则）' : ''}。</p>
                <p className="whitespace-pre-wrap break-words">{preview}</p>
                {entry.启用 && <details><summary className="cursor-pointer">查看本项默认内容</summary><p className="whitespace-pre-wrap break-words">{template.content}</p></details>}
                <p>不含运行时注入的事实、路径限制及命令协议。</p>
            </details>
        </details>
    );
};

export default VariableStepEditor;
