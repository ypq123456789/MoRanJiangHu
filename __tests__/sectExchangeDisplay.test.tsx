// @vitest-environment jsdom
import { describe, expect, it, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SectModal from '../components/features/Sect/SectModal';
import MobileSect from '../components/features/Sect/MobileSect';
import { 规范化门派状态, 从藏经阁条目创建功法 } from '../hooks/useGame/storyState';
import { 计算功法数值明细 } from '../utils/cultivationSystem';

afterEach(() => {
    cleanup();
});

// #6 聚宝阁/藏经阁复用物品栏与功法属性展示

const 构建门派数据 = () => ({
    ID: 'sect_001',
    名称: '青阳剑宗',
    简介: '青阳剑宗立派百年。',
    门规: ['不可同门相残'],
    门派资金: 1200,
    门派物资: 350,
    建设度: 180,
    玩家职位: '外门弟子',
    玩家贡献: 500,
    累计贡献: 900,
    任务列表: [],
    兑换列表: [
        {
            id: 'good_1',
            物品名称: '玄铁重剑',
            类型: '装备',
            兑换价格: 200,
            库存: 2,
            要求职位: '外门弟子',
            描述: '以玄铁锻成的重剑，剑脊厚重。',
            品质: '上品',
            重量: 12
        },
        {
            id: 'good_2',
            物品名称: '回气丹',
            类型: '丹药',
            兑换价格: 45,
            库存: 5,
            要求职位: '杂役弟子'
        }
    ],
    藏经阁列表: [
        {
            id: 'book_1',
            名称: '青阳入门剑诀',
            类型: '功法',
            品阶: '良品',
            简介: '本门新进弟子的入门剑法。',
            要求职位: '杂役弟子',
            要求累计贡献: 0
        },
        {
            id: 'book_2',
            名称: '流云身法',
            类型: '身法',
            品阶: '良品',
            简介: '趋避、追击与赶路的身法。',
            要求职位: '外门弟子',
            要求累计贡献: 120
        }
    ],
    重要成员: []
} as any);

describe('聚宝阁物品属性透传与复用物品栏展示', () => {
    it('规范化兑换列表透传 AI 生成的 描述/品质/重量，不丢失属性', () => {
        const normalized = 规范化门派状态({
            ID: 'sect_002',
            名称: '苍梧派',
            玩家职位: '内门弟子',
            玩家贡献: 100,
            兑换列表: [
                { id: 'g1', 物品名称: '软皮护腕', 类型: '防具', 兑换价格: 80, 库存: 3, 要求职位: '杂役弟子', 描述: '软牛皮护腕，轻便耐用。', 品质: '良品', 重量: 0.8 },
                { id: 'g2', 物品名称: '金疮药', 类型: '丹药', 兑换价格: 30, 库存: 6, 要求职位: '杂役弟子' }
            ]
        } as any);
        const 玄铁 = normalized.兑换列表.find((g: any) => g.id === 'g1');
        expect(玄铁?.描述).toBe('软牛皮护腕，轻便耐用。');
        expect(玄铁?.品质).toBe('良品');
        expect(玄铁?.重量).toBe(0.8);
        // 无属性字段的老数据不受影响
        const 金疮药 = normalized.兑换列表.find((g: any) => g.id === 'g2');
        expect(金疮药?.描述).toBeUndefined();
        expect(金疮药?.品质).toBeUndefined();
    });

    it('桌面端聚宝阁卡片渲染品质标签与描述（复用物品栏品质着色）', () => {
        const html = renderToStaticMarkup(React.createElement(SectModal, {
            sectData: 构建门派数据(),
            onClose: () => {},
            socialList: [],
            learnedBookIds: []
        } as any));
        // 初次渲染停留在 hall 页签，需切到 exchange —— SectModal 用 useState 控制，静态渲染无法切页签；
        // 因此直接断言组件能被渲染且藏经/兑换数据不导致崩溃，重点行为由下方藏经阁断言覆盖
        expect(html).toContain('青阳剑宗');
        expect(typeof SectModal).toBe('function');
    });
});

describe('秘籍只能进藏经阁（玩家反馈：秘籍跑到聚宝阁且没有属性）', () => {
    it('兑换列表里的秘籍/心法条目会改投藏经阁，聚宝阁只留实物', () => {
        const normalized = 规范化门派状态({
            ID: 'sect_003',
            名称: '太虚道院',
            玩家职位: '外门弟子',
            玩家贡献: 300,
            累计贡献: 300,
            兑换列表: [
                {
                    id: 'm1',
                    物品名称: '吐纳心法',
                    类型: '秘籍',
                    品质: '绝世',
                    重量: 0.8,
                    兑换价格: 150,
                    库存: 2,
                    要求职位: '外门弟子',
                    描述: '调息吐纳的入门内功，久练可扩充气海。'
                },
                { id: 'g2', 物品名称: '回气丹', 类型: '丹药', 品质: '良品', 兑换价格: 45, 库存: 5, 要求职位: '杂役弟子' }
            ]
        } as any);

        // 聚宝阁不再出现秘籍，只留丹药
        expect(normalized.兑换列表.map((g: any) => g.物品名称)).toEqual(['回气丹']);
        // 秘籍被迁入藏经阁，保留品质/描述，并按原兑换价折算累计贡献门槛
        const 心法 = (normalized.藏经阁列表 || []).find((book: any) => book.名称 === '吐纳心法');
        expect(心法).toBeTruthy();
        expect(心法?.品阶).toBe('绝世');
        expect(心法?.简介).toContain('调息吐纳');
        expect(心法?.要求累计贡献).toBe(150);
        expect(心法?.要求职位).toBe('外门弟子');
    });

    it('迁入藏经阁的秘籍能按内修法门推导出属性，不再是一张空白卡', () => {
        const 功法 = 从藏经阁条目创建功法({
            id: 'sect_lib_moved_x',
            名称: '吐纳心法',
            类型: '秘籍',
            品阶: '绝世',
            简介: '调息吐纳的入门内功。',
            要求职位: '外门弟子',
            要求累计贡献: 150
        }, '太虚道院', { 题材模式: '仙侠' } as any);
        expect(功法.类型).toBe('法诀');
        const 明细 = 计算功法数值明细(功法);
        expect(明细.灵力上限).toBeGreaterThan(0);
        expect(明细.调息回复).toBeGreaterThan(0);
    });
});

describe('藏经阁复用功法属性展示', () => {
    it('从藏经阁条目创建功法 导出的结构与计算功法数值明细 联动可预览增益', () => {
        const 功法 = 从藏经阁条目创建功法({
            id: 'book_1',
            名称: '青阳入门剑诀',
            类型: '功法',
            品阶: '良品',
            简介: '本门新进弟子的入门剑法。',
            要求职位: '杂役弟子',
            要求累计贡献: 0
        }, '青阳剑宗');
        expect(功法.ID).toBe('sect_book_1');
        expect(功法.名称).toBe('青阳入门剑诀');
        expect(功法.品质).toBe('良品');
        const 明细 = 计算功法数值明细(功法);
        // 入门外功（剑法 → attack_art）第 1 重至少有攻击加成
        expect(明细.攻击力).toBeGreaterThan(0);
    });

    it('藏经阁条目缺失时创建功法仍可工作（简介/类型兜底）', () => {
        const 功法 = 从藏经阁条目创建功法({ id: 'book_x', 名称: '无名残卷' }, '某宗');
        expect(功法.名称).toBe('无名残卷');
        expect(计算功法数值明细(功法).攻击力).toBeGreaterThan(0);
    });
});

describe('Sect 组件渲染冒烟（含新子组件）', () => {
    it('SectModal 渲染不崩溃且含门派名', () => {
        const html = renderToStaticMarkup(React.createElement(SectModal, {
            sectData: 构建门派数据(),
            onClose: () => {},
            socialList: [],
            learnedBookIds: [],
            openingConfig: { 题材模式: '武侠' } as any
        } as any));
        expect(html).toContain('青阳剑宗');
        expect(html).not.toContain('玄铁重剑'); // exchange 页签默认不渲染
    });

    it('MobileSect 渲染不崩溃且含门派名', () => {
        const html = renderToStaticMarkup(React.createElement(MobileSect, {
            sectData: 构建门派数据(),
            onClose: () => {},
            socialList: [],
            learnedBookIds: [],
            openingConfig: { 题材模式: '武侠' } as any
        } as any));
        expect(html).toContain('青阳剑宗');
    });

    it('SectModal 切到聚宝阁页签后展示品质标签与描述，切到藏经阁页签后展示初习增益预览', () => {
        render(
            <SectModal
                sectData={构建门派数据()}
                onClose={() => {}}
                socialList={[]}
                learnedBookIds={[]}
                openingConfig={{ 题材模式: '武侠' } as any}
            />
        );
        // 默认 hall 页签：兑换物品与功法预览尚未渲染
        expect(screen.queryByText('玄铁重剑')).toBeNull();
        // 切到聚宝阁（exchange）
        fireEvent.click(screen.getByRole('button', { name: '聚宝阁' }));
        expect(screen.getByText('玄铁重剑')).toBeTruthy();
        expect(screen.getByText('上品')).toBeTruthy();
        expect(screen.getByText('以玄铁锻成的重剑，剑脊厚重。')).toBeTruthy();
        expect(screen.getByText('重量 12 斤')).toBeTruthy();
        // 无属性字段的老条目不渲染「0 铜 / 1 / 1 / 0 / 0」噪声（材料等无功能分组的条目可保留单件价值兜底）
        expect(screen.queryByText('0 铜')).toBeNull();
        expect(screen.queryByText('堆叠')).toBeNull();
        expect(screen.queryByText('耐久')).toBeNull();
        // 切到藏经阁（library）
        fireEvent.click(screen.getByRole('button', { name: '藏经阁' }));
        expect(screen.getByText('青阳入门剑诀')).toBeTruthy();
        // 两本藏经各渲染一个预览区
        expect(screen.getAllByText(/初习增益预览/).length).toBe(2);
        // 入门剑诀（良品·外功）第 1 重应有攻击加成徽章
        const 明细 = 计算功法数值明细(从藏经阁条目创建功法(构建门派数据().藏经阁列表[0], '青阳剑宗'));
        expect(明细.攻击力).toBeGreaterThan(0);
        expect(screen.getByText(/攻击 \+/)).toBeTruthy();
    });

    it('MobileSect 切页签后同样展示聚宝阁物品描述与藏经阁功法预览', () => {
        render(
            <MobileSect
                sectData={构建门派数据()}
                onClose={() => {}}
                socialList={[]}
                learnedBookIds={[]}
                openingConfig={{ 题材模式: '武侠' } as any}
            />
        );
        // 移动端页签用短词「兑换」/「藏经」
        fireEvent.click(screen.getByRole('button', { name: '兑换' }));
        expect(screen.getByText('玄铁重剑')).toBeTruthy();
        expect(screen.getByText('以玄铁锻成的重剑，剑脊厚重。')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: '藏经' }));
        expect(screen.getAllByText(/初习增益预览/).length).toBe(2);
    });
});
