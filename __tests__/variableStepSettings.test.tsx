// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VariableModelSettings from '../components/features/Settings/VariableModelSettings';
import VariableStepEditor from '../components/features/Settings/VariableStepEditor';
import { 规范化接口设置 } from '../utils/apiConfig';
import { 世界书本体槽位, 创建默认内置提示词列表, 构建内置提示词导出数据, 解析内置提示词导入数据 } from '../utils/builtinPrompts';
import { getVariableStepPrompt, variableStepIds, variableStepSlot, variableStepTemplates } from '../prompts/runtime/variableSteps';

const config = (变量生成模式?: string, 变量生成并发数?: unknown) => 规范化接口设置({ 功能模型占位: { 变量生成模式, 变量生成并发数 } });

afterEach(cleanup);
describe('分步变量设置', () => {
    it('新旧设置默认并发 3，保留合法模式并约束并发数', () => {
        for (const settings of [规范化接口设置(null), config(), config('invalid', Infinity), config('parallel', '')]) {
            expect(settings.功能模型占位).toMatchObject({ 变量生成模式: 'parallel', 变量生成并发数: 3 });
        }
        expect(config('serial', 0).功能模型占位).toMatchObject({ 变量生成模式: 'serial', 变量生成并发数: 2 });
        expect(config('single', '7').功能模型占位).toMatchObject({ 变量生成模式: 'single', 变量生成并发数: 6 });
        expect(config('parallel', 4.8).功能模型占位.变量生成并发数).toBe(4);
    });

    it('切换模式只在并发下显示并发数，保存保留选择', () => {
        const onSave = vi.fn();
        const settings = config();
        settings.功能模型占位.变量计算独立模型开关 = false;
        render(<VariableModelSettings settings={settings} onSave={onSave} />);
        fireEvent.change(screen.getByLabelText('变量生成并发数'), { target: { value: '5' } });
        fireEvent.click(screen.getByLabelText(/串行分步/));
        expect(screen.queryByLabelText('变量生成并发数')).toBeNull();
        fireEvent.click(screen.getByText('保存设置'));
        expect(onSave.mock.calls[0][0].功能模型占位).toMatchObject({ 变量生成模式: 'serial', 变量生成并发数: 5 });
    });

    it('登记 15 项，开局与回合独立，共享规则同源，未启用及空白均回退', () => {
        const entries = 创建默认内置提示词列表();
        expect(new Set(variableStepTemplates.map(t => t.slot)).size).toBe(15);
        for (const t of variableStepTemplates) {
            expect(entries.find(e => e.槽位ID === t.slot)).toMatchObject({ 分类: '变量生成', 内容: t.content, 启用: false });
            expect(getVariableStepPrompt(undefined, t.id, t.opening)).toBe(t.content);
        }
        for (const id of variableStepIds) expect(getVariableStepPrompt(entries, id, true)).not.toBe(getVariableStepPrompt(entries, id, false));
        const entry = entries.find(e => e.槽位ID === variableStepSlot('shared', false))!;
        entry.内容 = '自定义';
        expect(getVariableStepPrompt(entries, 'shared', true)).not.toBe('自定义');
        entry.启用 = true;
        const imported = 解析内置提示词导入数据(构建内置提示词导出数据(entries));
        expect(getVariableStepPrompt(imported, 'shared', true)).toBe('自定义');
        entry.内容 = '   ';
        expect(getVariableStepPrompt(entries, 'shared', false)).toBe(getVariableStepPrompt(undefined, 'shared', true));
    });

    it('单项保存与预览、取消恢复、单项及全部恢复，保留旧单步', async () => {
        const save = vi.fn();
        const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
        const entries = 创建默认内置提示词列表();
        const legacy = entries.find(e => e.槽位ID === 世界书本体槽位.变量模型用户_常规)!;
        legacy.内容 = '旧规则'; legacy.启用 = true;
        const props = { requestConfirm: confirm, onSaveBuiltinPromptEntries: save };
        const { rerender } = render(<VariableStepEditor {...props} builtinPromptEntries={entries} />);
        fireEvent.change(screen.getByLabelText('分步模板'), { target: { value: variableStepSlot('social', true) } });
        fireEvent.change(screen.getByLabelText('分步模板内容'), { target: { value: '我的开局社交规则' } });
        fireEvent.click(screen.getByText('保存并启用本项'));
        await screen.findByText('已保存并启用本项。');
        const saved = save.mock.calls[0][0];
        expect(getVariableStepPrompt(saved, 'social', true)).toBe('我的开局社交规则');
        expect(getVariableStepPrompt(saved, 'social', false)).not.toBe('我的开局社交规则');
        rerender(<VariableStepEditor {...props} builtinPromptEntries={saved} />);
        expect(screen.getByText(/我的开局社交规则/, { selector: 'p' })).toBeTruthy();
        fireEvent.click(screen.getByText('恢复全部分步模板'));
        await waitFor(() => expect(document.querySelector('fieldset')!.disabled).toBe(false));
        expect(save).toHaveBeenCalledTimes(1);
        for (const action of ['恢复本项默认', '恢复全部分步模板']) {
            fireEvent.click(screen.getByText(action));
            await screen.findByText('已恢复默认。');
            const reset = save.mock.calls.at(-1)![0];
            expect(getVariableStepPrompt(reset, 'social', true)).toBe(getVariableStepPrompt(undefined, 'social', true));
            expect(reset).toContainEqual(legacy);
        }
    });
});
