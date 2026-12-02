// @vitest-environment jsdom
import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { 查找正文引用物品 } from '../components/features/Chat/MessageRenderers';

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
});
