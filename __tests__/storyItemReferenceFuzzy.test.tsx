// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { 渲染含档案引用文本, 查找正文引用物品 } from '../components/features/Chat/MessageRenderers';

// 本文件未启用 testing-library 的全局自动 cleanup：每个渲染用例结束后手动清理，
// 否则上一个用例的同名按钮会残留到下一个用例，造成「找到多个元素」的假失败。
afterEach(() => cleanup());

describe('正文物品引用的模糊匹配', () => {
    const 物品 = [
        { ID: 'bg_item_残卷', 名称: '散修吐纳残卷' },
        { ID: 'itm_1', 名称: '黄符纸' },
        { ID: 'itm_2', 名称: '淡黄符纸' },
        { ID: 'itm_3',名称: '回春堂脉账旧版本' }
    ];

    it('正文写简称、物品列表是全称时仍能匹配（真实 AI 局：残卷 ↔ 散修吐纳残卷）', () => {
        expect(查找正文引用物品('残卷', 物品 as any)?.ID).toBe('bg_item_残卷');
    });

    it('多候选时取名称最短、最接近正文叫法的那一个', () => {
        expect(查找正文引用物品('符纸', 物品 as any)?.ID).toBe('itm_1');
    });

    it('单字不模糊匹配，避免「剑」链到「青锋剑」这类乱链', () => {
        expect(查找正文引用物品('剑', [{ ID: 'w', 名称: '青锋剑' }] as any)).toBeNull();
    });

    it('互不包含的名称不匹配：旧账本 ≠ 回春堂脉账旧版本', () => {
        expect(查找正文引用物品('旧账本', 物品 as any)).toBeNull();
    });

    it('精确匹配仍优先于模糊匹配', () => {
        expect(查找正文引用物品('残卷', [{ ID: 'exact', 名称: '残卷' }, ...物品] as any)?.ID).toBe('exact');
    });

    it('物品模糊命中不能抢先于精确同名的地点：正文【回春堂】链到地图地点，而不是物品「回春堂药方」', () => {
        const onOpenMap = vi.fn();
        const onOpenItem = vi.fn();
        const mapNodes = [{ ID: 'loc_huichuntang', 名称: '回春堂', 层级: '子地点', 描述: '城中药铺。' }] as any[];
        render(
            <div>
                {渲染含档案引用文本('你走进【回春堂】，掌柜抬起了头。', [{ ID: 'itm_yaofang', 名称: '回春堂药方' }] as any[], onOpenItem, undefined, undefined, undefined, mapNodes, onOpenMap)}
            </div>
        );
        const locationBtn = screen.getByRole('button', { name: /回春堂/ });
        fireEvent.click(locationBtn);
        expect(onOpenMap).toHaveBeenCalledWith('loc_huichuntang');
        expect(onOpenItem).not.toHaveBeenCalled();
    });

    it('没有精确同名实体时，模糊物品匹配仍然生效：正文【残卷】链到物品「散修吐纳残卷」', () => {
        const onOpenMap = vi.fn();
        const onOpenItem = vi.fn();
        render(
            <div>
                {渲染含档案引用文本('他从怀里掏出【残卷】递给你。', [{ ID: 'bg_item_残卷', 名称: '散修吐纳残卷' }] as any[], onOpenItem, undefined, undefined, undefined, undefined, onOpenMap)}
            </div>
        );
        const itemBtn = screen.getByRole('button', { name: /残卷/ });
        fireEvent.click(itemBtn);
        expect(onOpenItem).toHaveBeenCalledWith('bg_item_残卷');
        expect(onOpenMap).not.toHaveBeenCalled();
    });

    it('精确同名的物品仍然优先于地点：物品与地点都叫「回春堂」时链到物品', () => {
        const onOpenMap = vi.fn();
        const onOpenItem = vi.fn();
        const mapNodes = [{ ID: 'loc_huichuntang', 名称: '回春堂', 层级: '子地点', 描述: '城中药铺。' }] as any[];
        render(
            <div>
                {渲染含档案引用文本('你把【回春堂】的匾额摘了下来。', [{ ID: 'itm_bian', 名称: '回春堂' }] as any[], onOpenItem, undefined, undefined, undefined, mapNodes, onOpenMap)}
            </div>
        );
        // 物品与地点同名：精确物品胜出，整句只渲染一个按钮，链到物品而不是地点
        const buttons = screen.getAllByRole('button', { name: /回春堂/ });
        expect(buttons).toHaveLength(1);
        fireEvent.click(buttons[0]);
        expect(onOpenItem).toHaveBeenCalledWith('itm_bian');
        expect(onOpenMap).not.toHaveBeenCalled();
    });

    it('引用名本身是歧义地名时不回退到模糊物品：【正堂】不链到「正堂钥匙」', () => {
        const onOpenMap = vi.fn();
        const onOpenItem = vi.fn();
        // 两座建筑里各有一间「正堂」：地点名歧义，正文指哪个都说不清。
        const mapNodes = [
            { ID: 'loc_zt_a', 名称: '正堂', 层级: '子地点', 描述: '前院正堂。' },
            { ID: 'loc_zt_b', 名称: '正堂', 层级: '子地点', 描述: '后院正堂。' }
        ] as any[];
        render(
            <div>
                {渲染含档案引用文本('你握着【正堂】钥匙走到门前。', [{ ID: 'itm_zt_key', 名称: '正堂钥匙' }] as any[], onOpenItem, undefined, undefined, undefined, mapNodes, onOpenMap)}
            </div>
        );
        // 歧义名既不生成地点按钮，也不允许回退到模糊物品「正堂钥匙」：
        // 整段按原文输出，没有任何可点错的按钮。
        expect(screen.queryAllByRole('button')).toHaveLength(0);
        expect(onOpenItem).not.toHaveBeenCalled();
        expect(onOpenMap).not.toHaveBeenCalled();
    });

    it('歧义名只吞掉自己那段：同句里唯一名「柴房」仍正常链接', () => {
        const onOpenMap = vi.fn();
        const mapNodes = [
            { ID: 'loc_zt_a', 名称: '正堂', 层级: '子地点', 描述: '前院正堂。' },
            { ID: 'loc_zt_b', 名称: '正堂', 层级: '子地点', 描述: '后院正堂。' },
            { ID: 'loc_caifang', 名称: '柴房', 层级: '子地点', 描述: '堆柴的小屋。' }
        ] as any[];
        render(
            <div>
                {渲染含档案引用文本('你从【柴房】绕到【正堂】后门。', [] as any[], undefined, undefined, undefined, undefined, mapNodes, onOpenMap)}
            </div>
        );
        const buttons = screen.getAllByRole('button');
        expect(buttons).toHaveLength(1);
        fireEvent.click(buttons[0]);
        expect(onOpenMap).toHaveBeenCalledWith('loc_caifang');
    });
});
