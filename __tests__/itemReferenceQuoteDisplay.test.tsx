// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { 渲染含档案引用文本 } from '../components/features/Chat/MessageRenderers';

afterEach(() => cleanup());

describe('正文物品引用渲染：书名号隐藏（玩家反馈）', () => {
    const 物品 = [{ ID: 'bg_item_残卷', 名称: '散修吐纳残卷', 类型: '秘籍', 品质: '凡品' }];

    it('《残卷》引用解析成物品后，按钮里不出现书名号，只显示物品名', () => {
        const nodes = 渲染含档案引用文本('可见的低阶吐纳《残卷》，平日里连耗子都懒得啃上一口。', 物品 as any);
        const { container } = render(<div>{nodes}</div>);
        const button = container.querySelector('button');
        expect(button).toBeTruthy();
        const text = (button?.textContent || '').trim();
        expect(text).not.toContain('《');
        expect(text).not.toContain('》');
        // 按钮展示解析到的物品全名（残卷 ↔ 散修吐纳残卷 的模糊匹配），而不是裸简称
        expect(text).toBe('散修吐纳残卷');
        // 正文其余部分原样保留
        expect(container.textContent).toContain('可见的低阶吐纳');
        expect(container.textContent).toContain('平日里连耗子都懒得啃上一口');
    });

    it('普通文本里没有引用时不受影响', () => {
        const { container } = render(<div>{渲染含档案引用文本('夜色笼罩着杂役西厢。', 物品 as any)}</div>);
        expect(container.textContent).toBe('夜色笼罩着杂役西厢。');
    });

    it('未收录的物品引用（尖括号）也去掉括号，只保留名字', () => {
        // 真实局截图：正文「一块巴掌大小的<焦尾铁牌>」——物品不在背包时旧逻辑原样输出尖括号。
        const { container } = render(<div>{渲染含档案引用文本('布面上静静躺着一块巴掌大小的<焦尾铁牌>，边缘残留着烟熏火烧的黑灰。', [])}</div>);
        const text = container.textContent || '';
        expect(text).toContain('焦尾铁牌');
        expect(text).not.toContain('<');
        expect(text).not.toContain('>');
    });

    it('英文协议标签（<thinking>）保持原样，不被当成物品名', () => {
        const { container } = render(<div>{渲染含档案引用文本('前文<thinking>后续', [])}</div>);
        expect(container.textContent).toContain('<thinking>');
    });
});
