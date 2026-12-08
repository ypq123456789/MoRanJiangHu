import { describe, expect, it } from 'vitest';
import { 构建变量路径登记提示, 校验变量命令是否登记 } from '../utils/variableRegistry';
import { applyStateCommand } from '../utils/stateHelpers';

const baseState = {
    角色: {
        姓名: '沈墨',
        当前精力: 80,
        状态: {
            外伤: '无'
        }
    },
    环境: {
        具体地点: '旧巷',
        天气: '阴'
    },
    社交: [
        {
            姓名: '阿青',
            关系状态: '同行',
            记忆: ['初见']
        }
    ],
    任务列表: [],
    约定列表: [],
    世界: {
        地图层级: [],
        地图建筑: []
    },
    战斗: {},
    剧情: {},
    剧情规划: {
        当前章任务: ['追查旧案'],
        待触发事件: ['夜访藏书阁'],
        镜头规划: ['雨夜对峙'],
        跨章延续事项: ['线索未明']
    },
    女主剧情规划: {
        女主条目: []
    },
    玩家门派: {}
};

describe('variableRegistry', () => {
    it('allows registered scalar updates and registered array pushes', () => {
        expect(校验变量命令是否登记({
            action: 'set',
            key: '角色.当前精力',
            value: 60
        }, baseState).allowed).toBe(true);

        expect(校验变量命令是否登记({
            action: 'push',
            key: '社交[0].记忆',
            value: '一起避雨'
        }, baseState).allowed).toBe(true);
    });

    it('blocks unregistered fields that the variable model invents', () => {
        const result = 校验变量命令是否登记({
            action: 'set',
            key: '角色.哈基米灵感值',
            value: 999
        }, baseState);

        expect(result.allowed).toBe(false);
        expect(result.reason).toBe('目标路径未登记');
    });

    it('shows the registered paths in the prompt sent to the variable model', () => {
        const prompt = 构建变量路径登记提示(baseState);

        expect(prompt).toContain('【变量路径登记表】');
        expect(prompt).toContain('- 角色.当前精力');
        expect(prompt).toContain('- 社交[0].记忆');
    });

    it('maps common inventory shorthand paths to the real player inventory', () => {
        expect(校验变量命令是否登记({
            action: 'push',
            key: '背包',
            value: { 名称: '回气丹', 堆叠数量: 1 }
        }, {
            ...baseState,
            角色: {
                ...baseState.角色,
                物品列表: []
            }
        }).normalizedKey).toBe('gameState.角色.物品列表');

        const result = applyStateCommand(
            { ...baseState.角色, 物品列表: [] } as any,
            baseState.环境 as any,
            baseState.社交 as any,
            baseState.世界 as any,
            baseState.战斗 as any,
            baseState.剧情 as any,
            baseState.剧情规划 as any,
            undefined,
            undefined,
            undefined,
            baseState.玩家门派 as any,
            baseState.任务列表 as any,
            baseState.约定列表 as any,
            '物品列表',
            { 名称: '聚气散', 堆叠数量: 2 },
            'push'
        );

        expect(result.char.物品列表).toEqual([
            expect.objectContaining({ 名称: '聚气散', 堆叠数量: 2 })
        ]);
    });

    it('keeps story planning roots registered as editable runtime sections', () => {
        const prompt = 构建变量路径登记提示(baseState);

        expect(prompt).toContain('- 剧情规划');
        expect(prompt).toContain('- 剧情规划.当前章任务');
        expect(prompt).toContain('- 女主剧情规划');
        expect(prompt).toContain('- 女主剧情规划.女主条目');
    });

    it('allows important male NSFW profile fields to be added to social records', () => {
        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].男娘设定',
            value: '男娘设定：女性化气质明确，常以柔雅衣饰示人。'
        }, baseState).allowed).toBe(true);

        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].扶她设定',
            value: '扶她设定：扶她身份与身体结构明确。'
        }, baseState).allowed).toBe(true);

        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].肉棒描述',
            value: '稳定私密档案描述'
        }, baseState).allowed).toBe(true);
    });

    it('allows variable generation to repair incomplete dialogue NPC base fields', () => {
        [
            ['社交[0].性别', '女'],
            ['社交[0].年龄', '十八'],
            ['社交[0].身份', '青云门弟子'],
            ['社交[0].境界', '炼气一层'],
            ['社交[0].简介', '本回合对白登场的长期承接人物。'],
            ['社交[0].是否主要角色', true],
            ['社交[0].是否在场', true],
            ['社交[0].天赋列表', []],
            ['社交[0].出身背景', { 名称: '宗门弟子' }],
            ['社交[0].当前装备', {}],
            ['社交[0].背包', []],
            ['社交[0].BUFF', []],
            ['社交[0].DEBUFF', []],
            ['社交[0].技艺', []],
            ['社交[0].力量', 5],
            ['社交[0].境界层级', 1]
        ].forEach(([key, value]) => {
            expect(校验变量命令是否登记({
                action: 'set',
                key: key as string,
                value
            }, baseState).allowed).toBe(true);
        });
    });

    it('blocks writes to deprecated coordinate map fields', () => {
        const result = 校验变量命令是否登记({
            action: 'push',
            key: '世界.地图建筑',
            value: { 名称: '旧式建筑' }
        }, baseState);

        expect(result.allowed).toBe(false);
        expect(result.reason).toBe('旧地图坐标字段已废弃');
    });

    it('ignores deprecated coordinate map writes when applying commands', () => {
        const result = applyStateCommand(
            baseState.角色 as any,
            baseState.环境 as any,
            baseState.社交 as any,
            baseState.世界 as any,
            baseState.战斗 as any,
            baseState.剧情 as any,
            baseState.剧情规划 as any,
            undefined,
            undefined,
            undefined,
            baseState.玩家门派 as any,
            baseState.任务列表 as any,
            baseState.约定列表 as any,
            '世界.地图建筑',
            { 名称: '旧式建筑' },
            'push'
        );

        expect(result.world.地图建筑).toEqual([]);
    });

    it('女主规划为空时只写一个键，也从一个完整骨架起步而不是残缺对象（diag_20261202151442 根因）', () => {
        const result = applyStateCommand(
            baseState.角色 as any,
            baseState.环境 as any,
            baseState.社交 as any,
            baseState.世界 as any,
            baseState.战斗 as any,
            baseState.剧情 as any,
            baseState.剧情规划 as any,
            undefined,
            undefined,
            undefined,
            baseState.玩家门派 as any,
            baseState.任务列表 as any,
            baseState.约定列表 as any,
            '女主剧情规划.女主镜头规划',
            [{ 女主姓名: '顾霜晚', 镜头标题: '檐下初见' }],
            'set'
        );

        // 四个顶层键必须齐全：下游导演后处理会对每个键直接 .filter，缺一个就会抛 reading 'filter'
        expect(Object.keys(result.heroinePlan || {}).sort()).toEqual(['女主互动事件', '女主条目', '女主镜头规划', '阶段推进']);
        expect(result.heroinePlan?.女主镜头规划).toEqual([{ 女主姓名: '顾霜晚', 镜头标题: '檐下初见' }]);
        expect(result.heroinePlan?.阶段推进).toEqual([]);
        expect(result.heroinePlan?.女主条目).toEqual([]);
        expect(result.heroinePlan?.女主互动事件).toEqual([]);
    });

    it('固定结构根上的数组路径 push 照常追加（行为不变）', () => {
        const result = applyStateCommand(
            baseState.角色 as any,
            baseState.环境 as any,
            baseState.社交 as any,
            baseState.世界 as any,
            baseState.战斗 as any,
            baseState.剧情 as any,
            baseState.剧情规划 as any,
            undefined,
            undefined,
            undefined,
            baseState.玩家门派 as any,
            baseState.任务列表 as any,
            baseState.约定列表 as any,
            '女主剧情规划.女主条目',
            { 女主姓名: '顾霜晚', 类型: '红颜' },
            'push'
        );

        // 数组路径 push：整条作为元素追加，骨架里的空数组照常接收
        expect(result.heroinePlan?.女主条目).toEqual([{ 女主姓名: '顾霜晚', 类型: '红颜' }]);
        expect(Object.keys(result.heroinePlan || {}).sort()).toEqual(['女主互动事件', '女主条目', '女主镜头规划', '阶段推进']);
    });
});

describe('NSFW 长期档案字段', () => {
    it('允许新 NPC 首次写入亲密边界档案嵌套字段与初夜/失贞档案', () => {
        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].亲密边界档案.基准矜持度',
            value: 70
        }, baseState).allowed).toBe(true);

        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].是否处女',
            value: false
        }, baseState).allowed).toBe(true);

        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].失贞档案.是否失贞',
            value: true
        }, baseState).allowed).toBe(true);

        expect(校验变量命令是否登记({
            action: 'push',
            key: '社交[0].子宫.内射记录',
            value: { 时间: '4219:09:17' }
        }, baseState).allowed).toBe(true);

        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].亲密边界档案.对他人边界.赵公子',
            value: { 好感度: 82, 边界原型: '欲望驱动型', 当前欲望值: 78 }
        }, baseState).allowed).toBe(true);

        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].亲密边界档案.对他人边界.赵公子.好感度',
            value: 85
        }, baseState).allowed).toBe(true);
    });

    it('仍然拦截与档案无关的自创字段', () => {
        expect(校验变量命令是否登记({
            action: 'set',
            key: '社交[0].心情指数',
            value: 1
        }, baseState).allowed).toBe(false);
    });

    it('push 只允许落在明确的数组字段上，数值字段会被拦截', () => {
        expect(校验变量命令是否登记({
            action: 'push',
            key: '社交[0].亲密边界档案.基准矜持度',
            value: 70
        }, baseState).allowed).toBe(false);

        expect(校验变量命令是否登记({
            action: 'push',
            key: '社交[0].首次亲密记录',
            value: { 类型: '口交' }
        }, baseState).allowed).toBe(true);
    });
});
