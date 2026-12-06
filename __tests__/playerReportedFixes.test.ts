// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { 规范化角色物品容器映射 } from '../hooks/useGame/stateTransforms';
import { 规范化门派状态, 规范化世界状态, 规范化战斗状态, 规范化剧情规划状态, 创建空剧情规划 } from '../hooks/useGame/storyState';
import { 将导演圣经投影为剧情规划视图 } from '../models/directorBible';
import { PromotionPyramid, 按职级分组 } from '../components/features/Sect/PromotionPyramid';
import SectModal from '../components/features/Sect/SectModal';
import { 构建势力关系图数据, 校验势力关系完全图 } from '../utils/worldFactionRelations';
import { 换章核心条件已生成 } from '../utils/storyRuleDisplay';
import { 构建开局角色建档摘要 } from '../hooks/useGame/openingStoryWorkflow';
import { 开局变量生成附加提示词, 构建开局变量生成审计重点 } from '../prompts/runtime/openingVariableGenerationInit';
import { 执行响应命令处理 } from '../hooks/useGame/responseCommandProcessor';
import { 规范化环境信息, 规范化社交列表 } from '../hooks/useGame/stateTransforms';

describe('5 项实机反馈专项回归测试', () => {
    it('1. 开局同名「旧储物袋」自动去重为 1 件且仅 1 件标为当前储物槽装备（兼容旧腰部字段迁移）', () => {
        const normalized = 规范化角色物品容器映射({
            姓名: '杨培强',
            出身背景: {
                名称: '落魄散修',
                描述: '携带一册残卷与旧储物袋。',
                效果: '无',
                初始物品: [
                    { 名称: '旧储物袋', 类型: '储物', 数量: 1, 描述: '挂在腰侧的陈旧储物袋' }
                ]
            },
            装备: {
                胸部: '粗布青衫',
                腿部: '粗布长裤',
                足部: '旧布鞋',
                腰部: 'itm_bag_ai'
            },
            物品列表: [
                { ID: 'bg_item_旧储物袋', 名称: '旧储物袋', 类型: '储物', 品质: '凡品', 堆叠数量: 1, 当前装备部位: '腰部' },
                { ID: 'itm_bag_ai', 名称: '旧储物袋', 类型: '储物', 品质: '凡品', 堆叠数量: 1, 描述: '挂在腰侧的陈旧储物袋，内藏残卷。', 当前装备部位: '腰部' }
            ]
        } as any, { 补建缺失装备引用: true });

        const bags = (normalized.物品列表 || []).filter((it: any) => it?.名称 === '旧储物袋');
        expect(bags).toHaveLength(1);
        expect(bags[0].堆叠数量).toBe(1);
        expect(bags[0].当前装备部位).toBe('储物');
        expect(normalized.装备?.储物).toBe(bags[0].ID);
        expect(normalized.装备?.腰部).toBe('无');
    });

    it('2. 活跃宗门缺失掌门时自动补出掌门，但不再为每个空缺职级硬塞占位同门（晋升金字塔允许中间层空缺）', () => {
        const sect = 规范化门派状态({
            ID: 'sect_chengxiao',
            名称: '澄霄真宫',
            玩家职位: '杂役弟子',
            重要成员: [
                { id: 'm1', 姓名: '韩映雪', 身份: '掌事师叔' },
                { id: 'm2', 姓名: '陆听澜', 身份: '外务执事' },
                { id: 'm3', 姓名: '沈清砚', 身份: '内门师兄' },
                { id: 'm4', 姓名: '陆明棠', 身份: '外门弟子' },
                { id: 'm5', 姓名: '沈知微', 身份: '杂役弟子' }
            ]
        });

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
        const grouped = 按职级分组(ladder, sect.重要成员, (r) => r);
        // 掌门不能缺席：缺掌门时会补一名具名掌门
        expect((grouped.get('掌门') || []).length, '职级「掌门」不应为空').toBe(1);
        // 玩家反馈：层级不必逐层满编，中间层级空缺更真实 —— 原档案没有副掌门/真传弟子时保持空缺，不再灌占位 NPC
        expect(grouped.get('副掌门') || []).toEqual([]);
        expect(grouped.get('真传弟子') || []).toEqual([]);
        // 原本具名的同门原样保留在各自职级
        expect((grouped.get('长老') || []).map((m) => m.姓名)).toContain('韩映雪');
        expect((grouped.get('执事') || []).map((m) => m.姓名)).toContain('陆听澜');
        // 原成员索引仍保留在开头，不破坏兼容测试断言
        expect(sect.重要成员[0]?.姓名).toBe('韩映雪');
    });

    it('3. 晋升之路不再在姓名前重复显示单姓圆圈，且 SectModal 中晋升之路全宽居上、贡献点总览在下方', () => {
        const html = renderToStaticMarkup(
            React.createElement(PromotionPyramid, {
                ladder: [{ rank: '掌门', lvl: 8 }, { rank: '长老', lvl: 6 }],
                members: [
                    { 姓名: '韩映雪', 身份: '长老·掌事师叔' },
                    { 姓名: '萧玄机', 身份: '掌门' }
                ],
                规范化: (r: string) => r,
                当前职级: '长老'
            })
        );
        expect(html).toContain('韩映雪');
        expect(html).toContain('萧玄机');
        // 无头像图片时不渲染带单姓的占位圆圈（如 "<span>韩</span><span>韩映雪</span>"）
        expect(html).not.toMatch(/>\s*韩\s*<\/span>\s*<span>韩映雪/);

        const sect = 规范化门派状态({
            ID: 'sect_chengxiao',
            名称: '澄霄真宫',
            玩家职位: '杂役弟子',
            重要成员: [{ id: 'm1', 姓名: '韩映雪', 身份: '长老' }]
        });
        const modalHtml = renderToStaticMarkup(React.createElement(SectModal, { sectData: sect, onClose: () => {} }));
        // 玩家后来要求删掉「同门晋升之路」这行标题，直接以金字塔区块本身定位
        const pyramidPos = modalHtml.indexOf('promotion-pyramid');
        const contribPos = modalHtml.indexOf('贡献点总览');
        expect(pyramidPos).toBeGreaterThan(-1);
        expect(modalHtml).not.toContain('同门晋升之路');
        expect(contribPos).toBeGreaterThan(pyramidPos);
    });

    it('4. 势力图与世界规范化消解友好/敌对矛盾、补全全部中立关系并严格满足 C(N,2) 条数', () => {
        const rawFactions = Array.from({ length: 11 }, (_, idx) => ({
            ID: `FCT-${idx + 1}`,
            名称: `势力${idx + 1}`,
            关系网: idx === 0
                ? { 'FCT-2': '友好', '势力3': '敌对' }
                : idx === 1
                    ? { 'FCT-1': '敌对' } // 与 FCT-1 矛盾：一边友好一边敌对
                    : {}
        }));

        const normalizedWorld = 规范化世界状态({ 势力列表: rawFactions });
        const graph = 构建势力关系图数据(normalizedWorld.势力列表);
        expect(graph.nodes).toHaveLength(11);
        expect(graph.edges).toHaveLength(55); // C(11, 2) = 55
        expect(校验势力关系完全图(11, graph.edges).valid).toBe(true);

        const conflictEdges = graph.edges.filter(
            (e) => (e.sourceId === 'FCT-1' && e.targetId === 'FCT-2') || (e.sourceId === 'FCT-2' && e.targetId === 'FCT-1')
        );
        expect(conflictEdges).toHaveLength(1);
        expect(conflictEdges[0].tone).toBe('bad');
        expect(graph.edges.some((e) => e.tone === 'neutral')).toBe(true);
    });

    it('5. 2.0 导演圣经投影与非空剧情规划规范化不再使换章规则 6 项全为未设定', () => {
        const projected = 将导演圣经投影为剧情规划视图(
            {
                版本: '2.0',
                世界观表层摘要: '玄衡界',
                顶层隐秘秩序: '暗流涌动',
                核心历史原罪: '旧案',
                终局方向与逆推因果: '破局',
                空间阶梯: [],
                前史导火索: [],
                主角核心困局: { 开局处境: '书斋避祸', 最大威胁源: '黑市', 手中唯一筹码或信息差: '残卷', 短中期推进动力: '脱身' },
                宏观分幕大纲: [{
                    幕次: 1,
                    标题: '青石镇血色入局',
                    核心矛盾: '黑市杀手搜城与自身被孤立',
                    主角目标与破局路径: '依托暗窖反杀破局并出镇',
                    关键势力与人物: ['鬼手罗', '俞月荷'],
                    跃迁至下一幕条件: '反杀追兵并在闭门前撤出青石镇',
                    当前状态: '推进中'
                }],
                当前幕次: 1,
                势力暗账: [],
                核心卡司: [],
                伏笔台账: [{
                    id: 'FS-001',
                    类型: '核心伏笔',
                    表面载体: '杨培强手中的残破古书',
                    底层真相: '上古阵图',
                    知情人: [],
                    盲区人物: [],
                    建议埋设阶段: '第1幕',
                    建议回收阶段: '第2幕',
                    触发或回收条件: '灵力激活书页',
                    状态: '已埋设'
                }],
                动态轨迹记录: []
            } as any,
            {} as any,
            创建空剧情规划(),
            undefined,
            [],
            [],
            '1:01:01:08:00'
        );

        expect(换章核心条件已生成(projected.storyPlan.换章规则, false)).toBe(true);
        expect(projected.storyPlan.换章规则.本章完成判定[0]).toContain('青石镇');
        expect(projected.storyPlan.换章规则.切章后需沉淀内容.length).toBeGreaterThan(0);
        expect(projected.storyPlan.换章规则.切章后需清空字段.length).toBeGreaterThan(0);
        expect(projected.storyPlan.换章规则.切章后需重建字段.length).toBeGreaterThan(0);

        const normalizedWithGoal = 规范化剧情规划状态({
            当前章目标: ['依托暗窖反杀破局'],
            换章规则: {}
        });
        expect(换章核心条件已生成(normalizedWithGoal.换章规则, false)).toBe(true);

        const emptyPlan = 规范化剧情规划状态({});
        expect(换章核心条件已生成(emptyPlan.换章规则, false)).toBe(false);
    });

    it('6. 根因阻断：建档摘要明确告知背景物品已物化，提示词禁止重复 push，且命令执行层拦截 AI 对背景占位储物袋的重复 push', () => {
        const roleSetup = 构建开局角色建档摘要({
            姓名: '杨培强',
            出身背景: {
                名称: '散修遗孤',
                描述: '父辈留下的残卷、旧债与无人庇护的处境。',
                效果: '提升散修生存能力',
                初始物品: [
                    { 名称: '残卷', 描述: '父辈留下的半部功法残篇', 数量: 1 },
                    { 名称: '旧储物袋', 描述: '破损的粗布储物袋', 数量: 1 }
                ]
            }
        });
        expect(roleSetup).toContain('出身背景必投初始物品');
        expect(roleSetup).toContain('旧储物袋');
        expect(roleSetup).toContain('bg_item_');
        expect(开局变量生成附加提示词).toContain('bg_item_');
        expect(开局变量生成附加提示词).toContain('set 角色.物品列表[i]');
        expect(构建开局变量生成审计重点({ fandomEnabled: false })).toContain('bg_item_');

        // 模拟开局阶段：角色已有被自动装备到腰部的 bg_item_旧储物袋 占位条目，
        // 若变量生成 AI 仍发出 push 角色.物品列表 = { ID: 'Item004', 名称: '旧储物袋', 类型: '储物', ... } + set 角色.装备.腰部 = 'Item004'
        const baseRole = 规范化角色物品容器映射({
            姓名: '杨培强',
            已补齐系统丹药预设: true,
            出身背景: {
                名称: '散修遗孤',
                初始物品: [
                    { 名称: '残卷', 描述: '父辈留下的半部功法残篇', 数量: 1 },
                    { 名称: '旧储物袋', 描述: '破损的粗布储物袋', 数量: 1 }
                ]
            },
            物品列表: [
                { ID: 'bg_item_残卷', 名称: '残卷', 类型: '杂物', 品质: '凡品', 描述: '父辈留下的半部功法残篇', 堆叠数量: 1, 最大耐久: 1, 当前耐久: 1, 价值: 0 },
                { ID: 'bg_item_旧储物袋', 名称: '旧储物袋', 类型: '杂物', 品质: '凡品', 描述: '破损的粗布储物袋', 堆叠数量: 1, 最大耐久: 1, 当前耐久: 1, 价值: 0, 当前装备部位: '腰部' }
            ],
            装备: { 腰部: 'bg_item_旧储物袋' }
        } as any);

        const baseState = {
            角色: baseRole,
            环境: 规范化环境信息({}),
            社交: [],
            世界: 规范化世界状态({}),
            战斗: 规范化战斗状态({}),
            玩家门派: 规范化门派状态({}),
            任务列表: [],
            约定列表: [],
            剧情: {} as any,
            剧情规划: 创建空剧情规划()
        };

        const nextState = 执行响应命令处理(
            {
                logs: [{ sender: '旁白', text: '杨培强摸了摸腰间那个磨损的旧储物袋，里面藏着父亲留下的残卷。' }],
                tavern_commands: [
                    {
                        action: 'push',
                        key: '角色.物品列表',
                        value: {
                            ID: 'Item004',
                            名称: '旧储物袋',
                            类型: '储物',
                            品质: '凡品',
                            重量: 0.5,
                            价值: 200,
                            当前耐久: 120,
                            最大耐久: 120,
                            描述: '挂在腰侧的陈旧储物袋，布面略有磨损，内里藏着杨培强如今最大的祸患——那卷残卷。',
                            词条列表: [{ 名称: '储物扩容', 属性: '最大负重', 类型: '固定值', 数值: 50 }],
                            当前装备部位: '腰部'
                        }
                    },
                    {
                        action: 'set',
                        key: '角色.装备.腰部',
                        value: 'Item004'
                    }
                ]
            } as any,
            baseState as any,
            {
                规范化环境信息,
                规范化社交列表,
                规范化世界状态,
                规范化战斗状态,
                规范化门派状态,
                规范化剧情状态: (raw?: any) => raw || {},
                规范化剧情规划状态,
                规范化女主剧情规划状态: (raw?: any) => raw,
                规范化同人剧情规划状态: (raw?: any) => raw,
                规范化同人女主剧情规划状态: (raw?: any) => raw,
                战斗结束自动清空: (raw?: any) => raw || {},
                规范化角色物品容器映射,
                设置角色: () => {},
                设置环境: () => {},
                设置社交: () => {},
                设置世界: () => {},
                设置战斗: () => {},
                设置玩家门派: () => {},
                设置任务列表: () => {},
                设置约定列表: () => {},
                设置剧情: () => {},
                设置剧情规划: () => {}
            } as any,
            undefined,
            { applyState: false, isOpeningRound: true }
        );

        const bags = (nextState.角色?.物品列表 || []).filter((it: any) => it?.名称 === '旧储物袋');
        expect(bags).toHaveLength(1);
        expect(bags[0].ID).toBe('bg_item_旧储物袋');
        expect(bags[0].类型).toBe('储物');
        expect(bags[0].价值).toBe(200);
        expect(bags[0].当前耐久).toBe(120);
        expect(bags[0].最大耐久).toBe(120);
        expect(bags[0].当前装备部位).toBe('储物');
        expect(nextState.角色?.装备?.储物).toBe('bg_item_旧储物袋');
        expect(nextState.角色?.装备?.腰部).toBe('无');
    });
});
