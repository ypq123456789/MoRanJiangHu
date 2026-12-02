// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { 渲染含档案引用文本 } from '../components/features/Chat/MessageRenderers';

afterEach(cleanup);

const 主角 = {
    姓名: '杨培强',
    简介: '散修遗孤，随身携带一枚残符。',
    天赋列表: [],
} as any;

const 女主 = {
    id: 'npc-yuehe',
    姓名: '俞月荷',
    叙事名称: '青衣女子',
    身份: '客栈掌柜之女',
    境界: '炼气',
    简介: '因残符被顾家追查的客栈掌柜之女。',
    是否在场: true,
    是否队友: true,
} as any;

const 路人 = {
    id: 'npc-tieying',
    姓名: '萧铁鹰',
    身份: '游方郎中',
    简介: '行踪诡秘的药商。',
    是否在场: false,
    是否队友: false,
} as any;

const 渲染正文 = (text: string, onOpenNpcDetail = vi.fn(), socialList: any[] = [女主, 路人]) => {
    const view = render(
        <div>{渲染含档案引用文本(text, [], undefined, socialList as any, onOpenNpcDetail, 主角)}</div>
    );
    return { ...view, onOpenNpcDetail };
};

describe('正文人物实体悬浮与跳转', () => {
    it('裸人名生成可点击人物按钮，女主与NPC点开各自档案', () => {
        const { onOpenNpcDetail } = 渲染正文('俞月荷看向萧铁鹰，杨培强没有说话。');
        const yuehe = screen.getByRole('button', { name: '俞月荷' });
        const tieying = screen.getByRole('button', { name: '萧铁鹰' });
        const player = screen.getByRole('button', { name: '杨培强' });

        yuehe.click();
        tieying.click();
        player.click();
        expect(onOpenNpcDetail.mock.calls).toEqual([['npc-yuehe'], ['npc-tieying'], ['__player__']]);
    });

    it('叙事名称同样可以点开对应人物档案', () => {
        const { onOpenNpcDetail } = 渲染正文('青衣女子推开窗。');
        screen.getByRole('button', { name: '青衣女子' }).click();
        expect(onOpenNpcDetail).toHaveBeenCalledWith('npc-yuehe');
    });

    it('书名号包裹的人名也生成人物按钮', () => {
        const { onOpenNpcDetail } = 渲染正文('《萧铁鹰》始终没有回头。');
        screen.getByRole('button', { name: /萧铁鹰/ }).click();
        expect(onOpenNpcDetail).toHaveBeenCalledWith('npc-tieying');
    });

    it('悬浮时给出人物简介，而不是空白浮层', () => {
        渲染正文('俞月荷十分紧张。');
        const button = screen.getByRole('button', { name: '俞月荷' });
        fireEvent.mouseEnter(button);
        expect(document.body.textContent).toContain('顾家追查');
    });

    it('同名人物不生成链接，避免跳错档案', () => {
        const 同名 = { ...路人, id: 'npc-other', 姓名: '俞月荷', 叙事名称: '' };
        渲染正文('俞月荷走进屋内。', vi.fn(), [女主, 同名]);
        expect(screen.queryByRole('button', { name: '俞月荷' })).toBeNull();
        expect(screen.getByText('俞月荷走进屋内。')).toBeTruthy();
    });

    it('人物与地点同名时按歧义处理，裸名不生成任何链接', () => {
        const 地点节点 = { ID: 'loc-yuehe', 名称: '俞月荷', 层级: '子地点' } as any;
        const view = render(
            <div>{渲染含档案引用文本('俞月荷在灯下。', [], undefined, [女主], vi.fn(), 主角, [地点节点])}</div>
        );
        expect(view.container.querySelectorAll('button')).toHaveLength(0);
        expect(view.container.textContent).toContain('俞月荷');
    });
});
