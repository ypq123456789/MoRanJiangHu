import { describe, expect, it, vi } from 'vitest';
import { 执行响应命令处理 } from '../hooks/useGame/responseCommandProcessor';
import { 检测NPC档案覆写风险命令 } from '../utils/npcRetentionGuard';
import { 构建变量路径登记提示 } from '../utils/variableRegistry';

const 创建测试女一档案 = (overrides: Record<string, any> = {}) => ({
    id: 'NPC-001',
    姓名: '云凛',
    性别: '女',
    年龄: 21,
    身份: '寒照玄府少主',
    境界: '炼气圆满',
    外貌描写: '眉眼清冷，肤色瓷白，神情自持。',
    身材描写: '身姿高挑纤细，腰线利落。',
    核心性格特征: '外冷内热，重诺寡言。',
    简介: '寒照玄府少主，近期曾遭杨家前哨管事刁难。',
    胸部描述: '玉润丰盈，轮廓匀称。',
    小穴描述: '名器·白虎粉鲍：紧致娇嫩，未经人事。',
    屁穴描述: '紧致含羞，尚未开发。',
    子宫: { 状态: '健康', 宫口状态: '紧闭' },
    失贞档案: { 是否失贞: false },
    是否处女: true,
    名器档案: [
        { 部位: '胸部', 名称: '无对应名器', 稳定描述: '玉润丰盈', 效果: { 说明: '无' } },
        { 部位: '小穴', 名称: '白虎粉鲍', 稳定描述: '紧致娇嫩', 效果: { 说明: '紧致加成' } },
        { 部位: '屁穴', 名称: '无对应名器', 稳定描述: '紧致含羞', 效果: { 说明: '无' } }
    ],
    是否主要角色: true,
    是否在场: true,
    记忆: ['与主角同行入西域。'],
    ...overrides
});

const 构建最小命令依赖 = () => ({
    规范化环境信息: (v: any) => v || {},
    规范化角色物品容器映射: (v: any) => v || {},
    规范化社交列表: (v: any) => (Array.isArray(v) ? v : []),
    规范化世界状态: (v: any) => v || {},
    规范化战斗状态: (v: any) => v || {},
    规范化门派状态: (v: any) => v || {},
    规范化剧情状态: (v: any) => v || {},
    规范化剧情规划状态: (v: any) => v || {},
    规范化女主剧情规划状态: (v: any) => v || {},
    规范化同人剧情规划状态: (v: any) => v || {},
    规范化同人女主剧情规划状态: (v: any) => v || {},
    战斗结束自动清空: (v: any) => v || {}
});

const 构建基础状态 = (social: any[]) => ({
    角色: { 姓名: '乔斯', 性别: '男', 物品列表: [], 装备: {} },
    环境: { 时间: '1:01:02:09:00', 具体地点: '驿站茶棚' },
    社交: social,
    世界: { 势力列表: [] },
    战斗: { 是否战斗中: false },
    玩家门派: { 重要成员: [] },
    任务列表: [],
    约定列表: [],
    剧情: {},
    剧情规划: {}
} as any);

describe('NPC 档案覆写防护（女一性别/核心档案锁）', () => {
    it('无正文性转证据时，拦截 set 社交[0].性别 = 男，且不得触发性转重建删光女性私密档案', () => {
        const 女一 = 创建测试女一档案();
        const response = {
            logs: [
                { sender: '旁白', text: '驿站前马嘶阵阵。' },
                { sender: '杨家前哨管事', text: '少废话，把货单交出来！' }
            ],
            tavern_commands: [
                { action: 'set', key: 'gameState.社交[0].性别', value: '男' },
                { action: 'set', key: 'gameState.社交[0].身份', value: '西域杨家前哨管事' },
                { action: 'set', key: 'gameState.社交[0].外貌描写', value: '四十余岁蓄须汉子，目光精明。' }
            ]
        } as any;

        const issues = 检测NPC档案覆写风险命令(response.tavern_commands, [女一], response);
        expect(issues.length).toBeGreaterThanOrEqual(1);

        const rejected = vi.fn();
        const nextState = 执行响应命令处理(response, 构建基础状态([女一]), 构建最小命令依赖(), undefined, {
            applyState: false,
            onCommandDiagnostic: (diag) => {
                if (diag.status === 'rejected') rejected(diag);
            }
        });

        expect(rejected).toHaveBeenCalled();
        expect(nextState.社交[0].性别).toBe('女');
        expect(nextState.社交[0].身份).toBe('寒照玄府少主');
        expect(nextState.社交[0].外貌描写).toBe('眉眼清冷，肤色瓷白，神情自持。');
        expect(nextState.社交[0].小穴描述).toBe('名器·白虎粉鲍：紧致娇嫩，未经人事。');
        expect(nextState.社交[0].子宫).toMatchObject({ 状态: '健康', 宫口状态: '紧闭' });
        expect(nextState.社交[0].名器档案).toHaveLength(3);
        expect(nextState.社交[0].性转记录).toBeUndefined();
    });

    it('整槽 set 社交[0] = {...} 同时改写既有女性主要角色身份与外貌时同样拦截', () => {
        const 女一 = 创建测试女一档案();
        const commands = [
            {
                action: 'set',
                key: 'gameState.社交[0]',
                value: {
                    id: 'NPC-001',
                    姓名: '云凛',
                    性别: '女',
                    身份: '杨家女管事',
                    外貌描写: '微胖中年妇人，穿粗布葛衣。'
                }
            }
        ];

        const issues = 检测NPC档案覆写风险命令(commands, [女一], {
            logs: [{ sender: '杨家女管事', text: '登记造册吧。' }]
        } as any);
        expect(issues).toHaveLength(1);
    });

    it('正常剧情仅推进女一职位头衔且未篡改性别/外貌时仍然允许', () => {
        const 女一 = 创建测试女一档案();
        const commands = [{ action: 'set', key: 'gameState.社交[0].身份', value: '寒照玄府代理府主' }];
        expect(检测NPC档案覆写风险命令(commands, [女一], {
            logs: [{ sender: '旁白', text: '玄府长老当众宣读了委任玉令。' }]
        } as any)).toEqual([]);
    });

    it('正文明确发生性转或身份揭穿时，允许变更性别', () => {
        const 女一 = 创建测试女一档案();
        const response = {
            logs: [{ sender: '旁白', text: '丹药入腹后风云骤变，云凛女扮男装的封印破碎，当场恢复男儿身。' }],
            tavern_commands: [{ action: 'set', key: 'gameState.社交[0].性别', value: '男' }]
        } as any;
        expect(检测NPC档案覆写风险命令(response.tavern_commands, [女一], response)).toEqual([]);
    });

    it('变量审查利用回合前快照或修复备注将误改的女一恢复原貌时，必须放行', () => {
        const 回合前女一 = 创建测试女一档案();
        const 已被错改女一 = 创建测试女一档案({
            性别: '男',
            身份: '杨家前哨管事',
            外貌描写: '蓄须中年管事。',
            性转记录: '女->男'
        });
        const restoreCommands = [
            { action: 'set', key: 'gameState.社交[0].性别', value: '女' },
            { action: 'set', key: 'gameState.社交[0].身份', value: '寒照玄府少主' },
            { action: 'set', key: 'gameState.社交[0].外貌描写', value: '眉眼清冷，肤色瓷白，神情自持。' }
        ];

        // 1) 通过回合前快照恢复
        expect(检测NPC档案覆写风险命令(restoreCommands, [已被错改女一], { logs: [] } as any, {
            beforeSocial: [回合前女一]
        })).toEqual([]);

        // 2) 多回合后已无纯净回合前快照，但用户写了审查备注或有误性转记录
        expect(检测NPC档案覆写风险命令(restoreCommands, [已被错改女一], { logs: [] } as any, {
            reviewNotes: '修正云凛档案，被管事覆盖了'
        })).toEqual([]);
    });

    it('变量路径登记提示明确说明 [0] 仅作字段结构示例而非只允许写社交[0]', () => {
        const prompt = 构建变量路径登记提示({ 社交: [创建测试女一档案()] });
        expect(prompt).toContain('[0]');
        expect(prompt).toContain('并非只开放第 0 项');
    });
});
