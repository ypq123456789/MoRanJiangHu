import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { 按职级分组, PromotionPyramid } from '../components/features/Sect/PromotionPyramid';
import { 创建开场基础状态, 规范化门派状态 } from '../hooks/useGame/storyState';
import { 同步地图节点人物列表 } from '../utils/mapNpcLocation';
import { 获取物品候选图标地址列表 } from '../utils/itemImage';

describe('晋升金字塔：职级与职务分离', () => {
    const ladder = [
        { rank: '掌门', lvl: 6 },
        { rank: '长老', lvl: 5 },
        { rank: '执事', lvl: 4 },
        { rank: '真传弟子', lvl: 3 },
        { rank: '内门弟子', lvl: 2 },
        { rank: '外门弟子', lvl: 1 },
        { rank: '杂役弟子', lvl: 0 }
    ];
    it('成员按职级入层，具体职责保留为职务', () => {
        const 分组 = 按职级分组(ladder, [
            { 姓名: '柳如烟', 身份: '外务执事' },
            { 姓名: '韩青', 身份: '杂役弟子' },
            { 姓名: '掌事师叔', 身份: '长老' }
        ], (x) => x);
        expect(分组.get('执事')?.[0]).toMatchObject({ 姓名: '柳如烟', 职务: '外务' });
        expect(分组.get('杂役弟子')?.[0]).toMatchObject({ 姓名: '韩青', 职务: '' });
        expect(分组.get('长老')?.[0]).toMatchObject({ 姓名: '掌事师叔' });
    });
    it('常见同门称谓（掌事师叔/藏经阁值守/内门师姐/真传师兄）可归入对应职级层并保留原职务', () => {
        const 分组 = 按职级分组(ladder, [
            { 姓名: '秦清砚', 身份: '掌事师叔' },
            { 姓名: '顾听澜', 身份: '藏经阁值守' },
            { 姓名: '顾明棠', 身份: '内门师姐' },
            { 姓名: '陆景行', 身份: '真传师兄' }
        ], (x) => x);
        expect(分组.get('长老')?.[0]).toMatchObject({ 姓名: '秦清砚', 职务: '掌事师叔' });
        expect(分组.get('执事')?.[0]).toMatchObject({ 姓名: '顾听澜', 职务: '藏经阁值守' });
        expect(分组.get('内门弟子')?.[0]).toMatchObject({ 姓名: '顾明棠', 职务: '内门师姐' });
        expect(分组.get('真传弟子')?.[0]).toMatchObject({ 姓名: '陆景行', 职务: '真传师兄' });
    });
    it('未完成职级也有空层，不会漏层', () => {
        const 分组 = 按职级分组(ladder, [], (x) => x);
        expect(分组.size).toBe(ladder.length);
        expect([...分组.values()].every((v) => v.length === 0)).toBe(true);
    });
    it('一层一行：职级在最左、同门紧跟、晋升条件在同右，空层保留但标「暂无同门」', () => {
        const html = renderToStaticMarkup(
            React.createElement(PromotionPyramid, {
                ladder: ladder.map((item) => ({ ...item, required: (item.lvl || 0) * 100, perks: ['基础任务'] })),
                members: [
                    { 姓名: '萧玄机', 身份: '掌门' },
                    { 姓名: '丁小乙', 身份: '杂役弟子' }
                ],
                规范化: (r: string) => r,
                当前职级: '杂役弟子',
                当前累计贡献: 50
            })
        );
        // 玩家反馈：图谱与「晋升条件」必须同源同层，所以空层不再被删掉，而是压缩成一行并标「暂无同门」
        expect(html).toContain('长老');
        expect(html).toContain('执事');
        expect(html).toContain('暂无同门');
        // 晋升条件并进同一行：门槛与特权都出现
        expect(html).toContain('50 / 600');
        expect(html).toContain('基础任务');
        // 职级名在该行中先于同门姓名出现（靠左）
        expect(html.indexOf('掌门')).toBeLessThan(html.indexOf('萧玄机'));
        expect(html.indexOf('杂役弟子')).toBeLessThan(html.indexOf('丁小乙'));
        // 行首不再有内部职级序号
        const rows = html.split('data-rank=').slice(1);
        for (const row of rows) {
            const text = row.slice(row.indexOf('>') + 1, row.indexOf('>') + 40);
            expect(text.trim().startsWith('<')).toBe(true);
        }
    });
});

describe('晋升金字塔人数分布', () => {
    it('开局同门按金字塔编制：掌门 1 人，越往下人越多，中间层级允许空缺', () => {
        const 开局 = 创建开场基础状态(
            { 姓名: '沈玄', 出身背景: { 名称: '寒门孤身' }, 所属门派ID: 'none', 门派职位: '无', 门派贡献: 0 } as any,
            {} as any,
            { 题材模式: '仙侠', 开局生成门派: true, 开局生成同门: true } as any
        );
        const ladder = [
            { rank: '掌门', lvl: 8 },
            { rank: '副掌门', lvl: 7 },
            { rank: '长老', lvl: 6 },
            { rank: '执事', lvl: 5 },
            { rank: '真传弟子', lvl: 4 },
            { rank: '内门弟子', lvl: 3 },
            { rank: '外门弟子', lvl: 2 },
            { rank: '杂役弟子', lvl: 1 }
        ];
        const 分组 = 按职级分组(ladder, 开局.玩家门派.重要成员, (r) => r);
        const 人数 = (rank: string) => (分组.get(rank) || []).length;
        expect(人数('掌门')).toBe(1);
        // 下宽上窄：外门、杂役明显多于内门/真传
        expect(人数('杂役弟子')).toBeGreaterThanOrEqual(4);
        expect(人数('外门弟子')).toBeGreaterThan(人数('内门弟子'));
        expect(人数('内门弟子')).toBeGreaterThanOrEqual(2);
        // 中间层不强求满编（副掌门在开局留空也允许，不生成占位 NPC）
        expect(人数('副掌门')).toBeLessThanOrEqual(1);
        expect(开局.玩家门派.重要成员.length).toBeLessThanOrEqual(20);
    });
});

describe('门派脏名清洗与地图/预置图回归', () => {
    it('门派名被派生修正时，同步替换简介、门规与同门简介中的脏名残留', () => {
        const normalized = 规范化门派状态({
            ID: 'sect_dirty_1',
            名称: '恩怨都不会',
            玩家职位: '杂役弟子',
            简介: '恩怨都不会立于山城要道，宗旨是以阵法守山。',
            门规: ['不得借恩怨都不会名义欺压百姓'],
            重要成员: [
                { id: 'm1', 姓名: '苏承岳', 身份: '外务执事', 简介: '恩怨都不会外务执事，负责照看新弟子。' }
            ]
        });
        expect(normalized.名称).not.toBe('恩怨都不会');
        expect(normalized.简介).not.toContain('恩怨都不会');
        expect(normalized.简介).toContain(normalized.名称);
        expect(normalized.门规[0]).toContain(normalized.名称);
        expect(normalized.重要成员[0]?.简介).toContain(normalized.名称);
        expect(normalized.重要成员[0]?.简介).not.toContain('恩怨都不会');

        // 即使名称已事先被改成合法专名，简介与同门名录中残留的非法旧名前缀也能被清洗
        const healed = 规范化门派状态({
            ID: 'sect_healed_1',
            名称: '金乌寺',
            玩家职位: '杂役弟子',
            简介: '恩怨都不会立于山城要道，宗旨是以阵法守山。',
            重要成员: [
                { id: 'm2', 姓名: '秦清砚', 身份: '掌事师叔', 简介: '恩怨都不会掌事师叔，负责巡守山门。' }
            ]
        });
        expect(healed.简介).toBe('金乌寺立于山城要道，宗旨是以阵法守山。');
        expect(healed.重要成员[0]?.简介).toBe('金乌寺掌事师叔，负责巡守山门。');
    });

    it('同步地图节点人物列表将同场女主落入最末级房间并在离场后移除', () => {
        const baseWorld: any = {
            地图层级: [
                { ID: 'DT-1', 名称: '落枫镇', 层级: '小地点', 人物ID列表: [] },
                { ID: 'DT-2', 名称: '济生药舍', 层级: '区地点', 父级ID: 'DT-1', 人物ID列表: [] },
                { ID: 'DT-3', 名称: '煎药小间', 层级: '子地点', 父级ID: 'DT-2', 人物ID列表: [] }
            ]
        };
        const env: any = { 小地点: '落枫镇', 具体地点: '济生药舍 > 煎药小间' };
        const synced = 同步地图节点人物列表(baseWorld, env, [
            { ID: 'npc_mingxin', 姓名: '明心', 是否在场: true }
        ], '沈玄');
        const room = synced.地图层级.find((n: any) => n.ID === 'DT-3');
        expect(room?.人物ID列表).toEqual(['npc_mingxin']);

        const afterLeave = 同步地图节点人物列表(synced, env, [
            { ID: 'npc_mingxin', 姓名: '明心', 是否在场: false }
        ], '沈玄');
        expect(afterLeave.地图层级.find((n: any) => n.ID === 'DT-3')?.人物ID列表).toEqual([]);
    });

    it('预置物品图标候选地址包含源站与双域名预置图镜像兜底', () => {
        const urls = 获取物品候选图标地址列表({
            ID: 'Item001',
            名称: '布衣',
            类型: '防具',
            品质: '凡品'
        } as any);
        expect(urls.length).toBeGreaterThanOrEqual(3);
        expect(urls[0]).toContain('cdn.nodeimage.com');
        expect(urls.some((u) => u.includes('/api/preset-image/') && u.includes(encodeURIComponent('布衣')))).toBe(true);
    });
});
