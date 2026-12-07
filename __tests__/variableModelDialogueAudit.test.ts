import { describe, expect, it } from 'vitest';
import { 构建正文对白人物审计提示 } from '../hooks/useGame/variableModelWorkflow';

describe('variable model dialogue NPC audit', () => {
    it('requires dialogue speakers missing from social records to be created by variable generation', () => {
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '旁白', text: '雨声压低了屋檐。' },
                { sender: '沈墨', text: '你是谁？' },
                { sender: '林婉儿', text: '我只是奉命守在这里。' }
            ]
        } as any, {
            角色: { 姓名: '沈墨' },
            环境: {},
            世界: {},
            社交: [],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        expect(prompt).toContain('本回合正文对白人物审计');
        expect(prompt).toContain('林婉儿');
        expect(prompt).toContain('push 社交');
        expect(prompt).toContain('完整 NPC 档案');
        expect(prompt).toContain('当前装备未确认的槽位写“无”');
        expect(prompt).toContain('不得凭身份、性别、门派、境界');
        expect(prompt).not.toContain('沈墨：本回合有独立对白框');
    });

    it('requires incomplete existing dialogue NPCs to be repaired instead of kept as story placeholders', () => {
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '林婉儿', text: '我记得你上一回合让我去后山。' }
            ]
        } as any, {
            角色: { 姓名: '沈墨' },
            环境: {},
            世界: {},
            社交: [
                {
                    姓名: '林婉儿',
                    身份: '剧情对话人物',
                    性别: '未知',
                    境界: '未知'
                }
            ],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        expect(prompt).toContain('社交[0]');
        expect(prompt).toContain('性别');
        expect(prompt).toContain('境界');
        expect(prompt).toContain('剧情对话人物');
        expect(prompt).toContain('不能继续保留半残');
    });

    it('requires title-like enemy dialogue speakers to be created in social records', () => {
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '旁白', text: '冷雾压低了竹林。' },
                { sender: '散修首领', text: '“把灵石交出来。”' }
            ]
        } as any, {
            角色: { 姓名: '杨培强' },
            环境: {},
            世界: {},
            社交: [],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        expect(prompt).toContain('散修首领');
        expect(prompt).toContain('push 社交');
        expect(prompt).toContain('完整 NPC 档案');
    });

    it('does not map a merchant speaker onto the first heroine (女一) when her profile mentions silk/merchant', () => {
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '旁白', text: '绸缎庄里人流如织。' },
                { sender: '丝绸商号掌柜', text: '客官要看些什么料子？' }
            ]
        } as any, {
            角色: { 姓名: '沈墨' },
            环境: {},
            世界: {},
            社交: [
                {
                    姓名: '苏婉儿',
                    身份: '明月圣女',
                    简介: '经营丝绸商号的掌柜之女',
                    是否主要角色: true
                }
            ],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        // 修复前：'丝绸商号掌柜' 会被反向子串命中到 女一(社交[0])，导致商人档案写进女一。
        // 修复后：该发送者应被视为未建档，必须 push 社交 新建独立 NPC。
        expect(prompt).toContain('丝绸商号掌柜：本回合有独立对白框');
        expect(prompt).toContain('push 社交');
        expect(prompt).not.toContain('丝绸商号掌柜：已匹配');
    });

    it('maps a profiled male speaker to his own slot even when the heroine intro mentions his name', () => {
        // 复现玩家反馈：女一简介提到“李四”，男NPC李四已建档，
        // 修复前审计提示会把李四映射到女一的 社交[0]，让变量更新覆盖女一档案。
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '旁白', text: '演武场上人声渐起。' },
                { sender: '李四', text: '师兄，我来迟了。' }
            ]
        } as any, {
            角色: { 姓名: '沈墨' },
            环境: {},
            世界: {},
            社交: [
                { 姓名: '苏婉儿', 身份: '明月圣女', 简介: '与李四青梅竹马，一同长大', 是否主要角色: true },
                { 姓名: '李四', 身份: '同门师兄', 简介: '主角的同门师兄', 是否主要角色: false, 性别: '男', 年龄: 24, 境界: '炼气三层', 关系状态: '同门', 出身背景: { 名称: '农家', 描述: 'x', 效果: 'y' }, 是否在场: true, 当前装备: {}, 记忆: [] }
            ],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        expect(prompt).toContain('李四：已匹配 `社交[1]`');
        expect(prompt).not.toContain('李四：已匹配 `社交[0]`');
    });

    it('warns when a speaker is matched by identity clues instead of an exact name', () => {
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '王掌柜', text: '客官里面请。' }
            ]
        } as any, {
            角色: { 姓名: '沈墨' },
            环境: {},
            世界: {},
            社交: [
                { 姓名: '王虎', 身份: '王掌柜', 简介: '杂货铺掌柜', 是否主要角色: false, 性别: '男', 年龄: 40, 境界: '凡人', 关系状态: '初识', 出身背景: { 名称: '商户', 描述: 'x', 效果: 'y' }, 是否在场: true, 当前装备: {}, 记忆: [] }
            ],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        expect(prompt).toContain('王掌柜：已匹配 `社交[0]`');
        expect(prompt).toContain('严禁把发送者的姓名、性别、身份、外貌');
    });

    it('does not add the mismatch warning when the sender matches the NPC name exactly', () => {
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '李四', text: '师兄，我来迟了。' }
            ]
        } as any, {
            角色: { 姓名: '沈墨' },
            环境: {},
            世界: {},
            社交: [
                { 姓名: '李四', 身份: '同门师兄', 简介: '主角的同门师兄', 是否主要角色: false, 性别: '男', 年龄: 24, 境界: '炼气三层', 关系状态: '同门', 出身背景: { 名称: '农家', 描述: 'x', 效果: 'y' }, 是否在场: true, 当前装备: {}, 记忆: [] }
            ],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        expect(prompt).toContain('李四：已匹配 `社交[0]`');
        expect(prompt).not.toContain('严禁把发送者的姓名、性别、身份、外貌');
    });

    it('prompts push 社交 instead of 社交[0] when heroine bio mentions an outside speaker title', () => {
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '旁白', text: '驿站外风雪骤紧。' },
                { sender: '杨家前哨管事', text: '把路引拿出来检查。' }
            ]
        } as any, {
            角色: { 姓名: '乔斯' },
            环境: {},
            世界: {},
            社交: [
                {
                    姓名: '云凛',
                    性别: '女',
                    身份: '寒照玄府少主',
                    简介: '与主角同行，方才刚摆脱杨家前哨管事的盘查。',
                    是否主要角色: true
                }
            ],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        expect(prompt).toContain('杨家前哨管事：本回合有独立对白框');
        expect(prompt).toContain('push 社交');
        expect(prompt).not.toContain('杨家前哨管事：已匹配 `社交[0]`');
    });

    it('guards major role title fallback without demanding field fills onto the wrong slot', () => {
        const prompt = 构建正文对白人物审计提示({
            logs: [
                { sender: '圣女', text: '退下吧。' }
            ]
        } as any, {
            角色: { 姓名: '沈墨' },
            环境: {},
            世界: {},
            社交: [
                {
                    姓名: '苏婉儿',
                    性别: '女',
                    身份: '明月圣女',
                    是否主要角色: true
                }
            ],
            战斗: {},
            玩家门派: {},
            任务列表: [],
            约定列表: []
        });

        expect(prompt).toContain('只有确系本人时才更新 `社交[0]`');
        expect(prompt).toContain('push 社交 = {...}');
        expect(prompt).not.toContain('本回合必须用 `set 社交[0].字段 = ...`');
    });
});
