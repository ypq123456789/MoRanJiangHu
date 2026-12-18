import { describe, expect, it } from 'vitest';
import { buildVariableSteps, variablePathOwner, variableStepScope } from '../hooks/useGame/variableStepContext';

const make = (): any => ({
    playerInput: '', parsedResponse: { logs: [{ sender: '旁白', text: '天色渐暗。' }] },
    baseState: { 环境: { 时间: '1:01:01:10:00' }, 角色: { 姓名: '安宁', 物品列表: [], 金钱: { 铜钱: 100 } },
        世界: { 地图层级: ['地图秘密'] }, 社交: [], 战斗: {}, 玩家门派: {}, 任务列表: [], 约定列表: [] },
    promptPool: [], worldEvolutionEnabled: true, extraPromptAppend: '禁止整包注入'
});
const run = (p: any, config = {}) => buildVariableSteps(p, config).filter(s => !s.skip);

describe('分域上下文', () => {
    it('归一化路径后只授权唯一域，不能绕过角色与世界边界', () => {
        expect(variablePathOwner('gameState.角色.当前精力')).toBe('player');
        expect(variablePathOwner('角色.物品列表[1].名称')).toBe('inventory');
        expect(variablePathOwner('背包[0]')).toBe('inventory');
        expect(variablePathOwner('角色.金钱.货币桶.灵石')).toBe('inventory');
        expect(variablePathOwner('货币桶.灵石')).toBeUndefined();
        expect(variablePathOwner('角色.货币桶.灵石')).toBeUndefined();
        expect(variablePathOwner('角色.门派贡献')).toBe('world');
        expect(variablePathOwner('社交[3].当前装备')).toBe('social');
        expect(variablePathOwner('约定列表[4]')).toBe('tasks');
        for (const path of ['角色', '世界', '世界.地图层级', '世界.活跃NPC列表', '世界.进行中事件', '剧情.摘要', '游戏初始时间']) {
            expect(variablePathOwner(path)).toBeUndefined();
        }
    });
    it('普通空闲回合仅环境与主角，活跃状态、命令和规划独立触发', () => {
        const p = make();
        expect(run(p).map(s => s.id)).toEqual(['environment', 'player']);
        p.baseState.战斗.是否战斗中 = true;
        p.baseState.任务列表 = [{ 当前状态: '进行中' }];
        p.parsedResponse.t_var_plan = '接任门派职位；买了茶；推进送信任务';
        p.parsedResponse.tavern_commands = [{ action: 'push', key: '社交', value: { 姓名: '新朋友' } }];
        const steps = run(p);
        expect(steps).toHaveLength(7);
        expect(steps[3].context).toContain('新朋友');
        expect(steps[1].context).not.toMatch(/新朋友|买了茶|铜钱|禁止整包注入|地图秘密/);
    });
    it('每步保留长背景原文，不因局部否定语句漏掉其他线索', () => {
        const p = make();
        p.isOpeningRound = true;
        p.playerInput = '|旧年|历史事件：战斗、接任务|\n'.repeat(100) + '|今年|到达村庄|\n开局地点：竹林';
        p.parsedResponse.t_var_plan = '本回合未启用战斗状态，未接受任务，未立约定。';
        const steps = run(p);
        expect(steps.map(s => s.id)).toEqual(expect.arrayContaining(['tasks', 'battle']));
        for (const step of steps) expect(step.context).toContain(p.playerInput);
    });
    it('静默在场人物、进行中任务、顺带提及的物品与店铺不触发空请求', () => {
        const p = make();
        p.playerInput = '在茶馆坐坐';
        p.parsedResponse.logs[0].text = '午后坐在店铺里吃饭，长剑挂在腰间。邻桌老人说道：“这茶不错。”你望着窗外街道，同门师兄不在此处。';
        p.parsedResponse.t_var_plan = '推进时间；无其他变化';
        p.baseState.角色.物品列表 = [{ 名称: '长剑' }];
        p.baseState.社交 = [{ 姓名: '师姐', 是否在场: true, 是否队友: true }];
        p.baseState.任务列表 = [{ 标题: '送信', 当前状态: '进行中' }];
        expect(run(p).map(s => s.id)).toEqual(['environment', 'player']);
    });
    it('有实际证据时社交、任务、经济与账本仍触发', () => {
        const p = make();
        p.parsedResponse.logs[0].text = '师姐把信交给你，提醒送信一事。你在柜台买了干粮，付了铜钱。';
        p.baseState.社交 = [{ 姓名: '师姐', 是否在场: true }];
        p.baseState.任务列表 = [{ 标题: '送信', 当前状态: '进行中' }];
        expect(run(p).map(s => s.id)).toEqual(expect.arrayContaining(['inventory', 'social', 'tasks', 'world']));
        const q = make();
        q.baseState.战斗.是否战斗中 = true;
        q.baseState.社交 = [{ 姓名: '师姐', 是否在场: true }];
        expect(run(q).map(s => s.id)).toEqual(expect.arrayContaining(['social', 'battle']));
    });
    it('模糊的打赏也核对经济与社交', () => {
        const p = make();
        p.parsedResponse.logs[0].text = '临走时，他随手打赏了店小二。';
        expect(run(p).map(s => s.id)).toEqual(expect.arrayContaining(['inventory', 'social']));
    });
    it('命中尾部保留真实索引，过滤媒体和旧档详情', () => {
        const p = make();
        p.baseState.社交 = Array.from({ length: 85 }, (_, i) => ({ 姓名: `路人${i}号`, 简介: `详情${i}号`, 图片档案: '图片秘密' }));
        p.parsedResponse.logs.push({ sender: '路人84号', text: '我到了。' });
        const ctx = run(p).find(s => s.id === 'social')!.context;
        expect(ctx).toContain('社交[84]');
        expect(ctx).toContain('详情84号');
        expect(ctx).not.toMatch(/详情0号|图片秘密/);
    });
    it('开局大批人物与物品按原索引独占分片，且只有首批允许新建', () => {
        const p = make();
        p.isOpeningRound = true;
        p.baseState.社交 = Array.from({ length: 17 }, (_, i) => ({ 姓名: `人物${i}` }));
        p.baseState.角色.物品列表 = Array.from({ length: 44 }, (_, i) => ({ 名称: `资源${i}` }));
        for (const [id, size] of [['inventory', 44], ['social', 17]] as const) {
            const steps = run(p).filter(s => s.id === id);
            expect(steps.length).toBeGreaterThan(1);
            expect(new Set(steps.map(s => s.label)).size).toBe(steps.length);
            expect(steps.filter(s => s.batch?.first)).toHaveLength(1);
            expect(steps.flatMap(s => s.batch?.indices)).toEqual(Array.from({ length: size }, (_, i) => i));
            for (const s of steps) expect(() => JSON.parse(s.context.match(/原索引详档】([^\n]+)/)![1])).not.toThrow();
        }
    });
    it('声明对白按曾用名和叙事名称命中；单批和零命中均隔离其他索引', () => {
        const p = make();
        p.baseState.社交 = [{ 姓名: '甲', 叙事名称: '船家' }, { 姓名: '乙', 曾用名: ['小二'] }, { 姓名: '丙', 简介: '远方秘密' }];
        p.parsedResponse.declaredSpeakers = ['船家', '小二'];
        p.parsedResponse.t_var_plan = '获得新物品';
        p.baseState.角色.物品列表 = [{ 名称: '手帕', 描述: '陈年秘密' }];
        const steps = run(p);
        expect(steps.find(s => s.id === 'social')?.batch?.indices).toEqual([0, 1]);
        expect(steps.find(s => s.id === 'inventory')?.batch?.indices).toEqual([]);
        expect(steps.map(s => s.context).join('')).not.toContain('秘密');
    });
    it('关闭独立演变时只按证据选择具体世界字段，仍不分配地图', () => {
        const p = make();
        p.isOpeningRound = true;
        p.worldEvolutionEnabled = false;
        p.baseState.世界.势力列表 = [{ 名称: '寒山门' }];
        p.baseState.世界.江湖史册 = ['其他史料'];
        p.parsedResponse.t_var_plan = '更新势力列表';
        const step = run(p).find(s => s.id === 'world')!;
        expect(step.context).toContain('寒山门');
        expect(step.context).not.toMatch(/地图秘密|其他史料/);
        expect(variableStepScope('world', false)).toContain('世界.势力列表');
        expect(variableStepScope('world', true)).not.toContain('世界.势力列表');
        expect(variablePathOwner('世界.势力列表', false)).toBe('world');
        expect(variablePathOwner('世界.地图层级', false)).toBeUndefined();
    });
    it('按题材、功能、作用域和领域筛选世界书，避免泄漏模板', () => {
        const p = make();
        p.openingConfig = { 题材模式: '现代都市' };
        Object.assign(p.baseState.角色, { 当前内力: 12, 当前口渴: 9, 私密描述: '隐藏' });
        p.worldbooks = [{ id: 'book', 标题: '测试', 启用: true, 条目: ['天气', '主角', '仙侠主角', '主角口渴', '主角任务'].map((标题, i) => ({
            id: `b${i}`, 标题, 内容: `测试文本${i}`, 启用: true, 作用域: [i === 4 ? 'main' : 'variable_calibration'], 注入模式: 'always'
        })) }];
        const [env, player] = run(p, { 启用饱腹口渴系统: false, 启用修炼体系: false });
        expect(env.context).toContain('测试文本0');
        expect(player.context).toContain('测试文本1');
        expect(player.context).not.toMatch(/测试文本[0234]|内力|口渴|隐藏/);
    });
    it('开局性别硬约束传给所有创建人物步骤，预设图清单与门派梯队按域注入', () => {
        const p = make();
        p.isOpeningRound = true;
        p.openingConfig = { 题材模式: '武侠', 允许生成性别: ['女'], 开局生成同门: true };
        p.openingTaskContext = {
            openingPartnerSetupText: '初始伙伴设定',
            openingConfigText: '- AI 生成角色性别硬约束：本次只允许新生成的 NPC、开局伙伴、组织成员、队友、路人、敌人与任务人物使用这些性别：女。不得生成未允许性别的新角色；不得用“未知性别/待定/不详”绕过限制。'
        };
        p.baseState.角色.所属门派ID = 'sect1';
        p.baseState.玩家门派 = { ID: 'sect1', 名称: '寒山门', 重要成员: [] };
        p.baseState.战斗 = { 是否战斗中: true, 敌方: [{ 姓名: '对手' }] };
        p.baseState.任务列表 = [{ 标题: '送信', 当前状态: '进行中' }];
        const steps = run(p);
        const byId = (id: string) => steps.filter(step => step.id === id).map(step => step.context).join('\n');
        for (const id of ['social', 'world', 'battle', 'tasks']) {
            expect(byId(id), id).toContain('AI 生成角色性别硬约束');
            expect(byId(id), id).toContain('使用这些性别：女');
        }
        for (const id of ['environment', 'player', 'inventory']) expect(byId(id), id).not.toContain('性别硬约束');
        for (const id of ['inventory', 'social', 'world']) expect(byId(id), id).toContain('预设图物品优先');
        expect(byId('environment')).not.toContain('预设图物品优先');
        expect(byId('world')).toContain('8 个层级每层至少 1 名具名成员');
        expect(byId('world')).toContain('`掌门` 严格只有 1 名');
        expect(byId('social')).not.toContain('门派梯队初始化');
    });
    it('世界书按领域选规则时保留命中行之后的正文续行', () => {
        const p = make();
        p.worldbooks = [{ id: 'book', 标题: '测试', 启用: true, 条目: [{
            id: 'rule', 标题: '自定义规则', 启用: true, 作用域: ['variable_calibration'], 注入模式: 'always',
            内容: 'NPC 好感规则：\n增量固定为五点，不得重复累计。\n天气变化时同步更新时辰。'
        }] }];
        p.parsedResponse.t_var_plan = '更新 NPC 好感；天气转阴';
        const steps = run(p);
        const social = steps.find(step => step.id === 'social')!.context;
        expect(social).toContain('NPC 好感规则');
        expect(social).toContain('增量固定为五点');
        expect(social).not.toContain('天气变化时同步更新时辰');
        expect(steps.find(step => step.id === 'environment')!.context).toContain('天气变化时同步更新时辰');
    });

});
