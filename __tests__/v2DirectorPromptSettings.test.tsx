// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi} from 'vitest';
import { cleanup, fireEvent, render, screen} from '@testing-library/react';
import V2DirectorPromptSettings, { useV2DirectorPromptDrafts} from '../components/features/Settings/V2DirectorPromptSettings';
import { 构建V2阶段叙事提示词, 规范化导演提示词配置} from '../prompts/runtime/storyV2Narrative';
import { 默认游戏设置, 规范化游戏设置} from '../utils/gameSettings';
import type { 游戏设置结构} from '../types';

afterEach(async () => {
cleanup();
await new Promise(resolve => setImmediate(resolve));
});

describe('导演提示词配置规范化与注入', () => {
it('缺失、非法类型与空对象都视为沿用内置默认，不额外注入', () => {
expect(规范化导演提示词配置(undefined)).toBeUndefined();
expect(规范化导演提示词配置(null)).toBeUndefined();
expect(规范化导演提示词配置('开局要求')).toBeUndefined();
expect(规范化导演提示词配置([])).toBeUndefined();
expect(规范化导演提示词配置({})).toBeUndefined();
expect(规范化导演提示词配置({ 开局叙事要求: 123, 后续回合叙事要求: null})).toBeUndefined();
expect(构建V2阶段叙事提示词(undefined, 'opening')).toBe('');
expect(构建V2阶段叙事提示词({}, 'main')).toBe('');
});

it('显式空白保留为空字符串且不注入，非空多行内容原样保存', () => {
expect(规范化导演提示词配置({ 开局叙事要求: ' \n '})).toEqual({ 开局叙事要求: ''});
expect(构建V2阶段叙事提示词({ 导演提示词配置: { 开局叙事要求: ''}}, 'opening')).toBe('');
expect(规范化导演提示词配置({ 后续回合叙事要求: ' 第一行\n第二行 '}))
.toEqual({ 后续回合叙事要求: ' 第一行\n第二行 '});
});

it('开局与后续回合互不串扰', () => {
const config = { 导演提示词配置: { 开局叙事要求: '开局钩子', 后续回合叙事要求: '回合张力'}};
expect(构建V2阶段叙事提示词(config, 'opening')).toBe('【2.0 开局叙事要求】\n开局钩子');
expect(构建V2阶段叙事提示词(config, 'main')).toBe('【2.0 后续回合叙事要求】\n回合张力');
expect(构建V2阶段叙事提示词({ 导演提示词配置: { 开局叙事要求: '只有开局'}}, 'main')).toBe('');
});

it('游戏设置规范化保留自定义值，恢复默认后不从 fallback 带回旧覆盖', () => {
const fallback: 游戏设置结构 = {
...默认游戏设置,
导演提示词配置: { 开局叙事要求: '旧覆盖'}
};
expect(规范化游戏设置({...默认游戏设置, 导演提示词配置: { 后续回合叙事要求: '新覆盖'}}, fallback).导演提示词配置)
.toEqual({ 后续回合叙事要求: '新覆盖'});
expect(规范化游戏设置({...默认游戏设置}, fallback).导演提示词配置).toBeUndefined();
expect(规范化游戏设置({...默认游戏设置, 导演提示词配置: { 开局叙事要求: ' '}}, fallback).导演提示词配置)
.toEqual({ 开局叙事要求: ''});
});
});

const EditorHarness: React.FC<{ settings: 游戏设置结构; onApply: () => void}> = ({ settings, onApply}) => {
const editor = useV2DirectorPromptDrafts(settings);
return (
<>
<div data-testid="saved-config">{JSON.stringify(editor.savedConfig?? null)}</div>
<div data-testid="draft-config">{JSON.stringify(editor.draftConfig?? null)}</div>
<V2DirectorPromptSettings editor={editor} enabled onApply={onApply} />
</>
);
};

describe('导演提示词编辑器草稿', () => {
it('编辑只改草稿不改已保存值，恢复默认与明确留空都能表达', () => {
const settings: 游戏设置结构 = {
...默认游戏设置,
导演提示词配置: { 开局叙事要求: '已保存开局', 后续回合叙事要求: '已保存后续'}
};
render(<EditorHarness settings={settings} onApply={vi.fn()} />);
fireEvent.click(screen.getByRole('button', { name: /导演叙事提示词/}));

const opening = screen.getByLabelText('开局叙事提示词') as HTMLTextAreaElement;
expect(opening.value).toBe('已保存开局');
fireEvent.change(opening, { target: { value: '草稿开局'}});
expect(screen.getByTestId('saved-config').textContent).toContain('已保存开局');
expect(screen.getByTestId('draft-config').textContent).toContain('草稿开局');
expect(screen.getByText(/未应用的修改/)).toBeTruthy();

fireEvent.click(screen.getByRole('button', { name: '恢复默认开局叙事提示词'}));
expect(screen.getByTestId('draft-config').textContent).not.toContain('开局叙事要求');

const main = screen.getByLabelText('后续回合叙事提示词') as HTMLTextAreaElement;
fireEvent.change(main, { target: { value: ''}});
expect(JSON.parse(screen.getByTestId('draft-config').textContent || 'null'))
.toEqual({ 后续回合叙事要求: ''});
});

it('已保存内容在其他位置更新且本地有草稿时提示冲突，可放弃草稿', () => {
const initial: 游戏设置结构 = {
...默认游戏设置,
导演提示词配置: { 开局叙事要求: '旧已保存'}
};
const { rerender} = render(<EditorHarness settings={initial} onApply={vi.fn()} />);
fireEvent.click(screen.getByRole('button', { name: /导演叙事提示词/}));
fireEvent.change(screen.getByLabelText('开局叙事提示词'), { target: { value: '本地草稿'}});

rerender(<EditorHarness settings={{...默认游戏设置, 导演提示词配置: { 开局叙事要求: '外部新已保存'}}} onApply={vi.fn()} />);
expect(screen.getByText(/已在其他位置更新/)).toBeTruthy();
expect(screen.getByTestId('draft-config').textContent).toContain('本地草稿');
expect(screen.getByTestId('saved-config').textContent).toContain('外部新已保存');

fireEvent.click(screen.getByRole('button', { name: '使用最新已保存的开局叙事提示词'}));
expect((screen.getByLabelText('开局叙事提示词') as HTMLTextAreaElement).value).toBe('外部新已保存');
expect(screen.queryByText(/已在其他位置更新/)).toBeNull();
});
});
