import { describe, expect, it } from 'vitest';
import { 提取亲密行为类型 } from '../hooks/useGame/responseCommandProcessor';
import { 规范化社交列表 } from '../hooks/useGame/stateTransforms';

describe('亲密行为判定：口交不因口部动作词误判', () => {
    it('含住指尖/吮吸手指/舔弄耳垂等不含性器的动作不判口交', () => {
        expect(提取亲密行为类型('她低下头，含住你的指尖，轻轻吸吮。', { 性别: '女' })).not.toContain('口交');
        expect(提取亲密行为类型('她害羞地把自己的手指含进嘴里。', { 性别: '女' })).not.toContain('口交');
        expect(提取亲密行为类型('他俯身舔弄她的耳垂。', { 性别: '男' })).not.toContain('口交');
        expect(提取亲密行为类型('他低头含住她挺立的乳尖。', { 性别: '男' })).not.toContain('口交');
    });

    it('口部动作与性器同句时仍判口交，明确词无需上下文', () => {
        expect(提取亲密行为类型('她跪下身来，含住他炽热的肉棒。', { 性别: '女' })).toContain('口交');
        expect(提取亲密行为类型('她低头吮吸他的分身。', { 性别: '女' })).toContain('口交');
        expect(提取亲密行为类型('他俯身舔弄她的蜜穴。', { 性别: '男' })).toContain('口交');
        expect(提取亲密行为类型('她为他口交。', { 性别: '女' })).toContain('口交');
    });
});

describe('名器档案：女主三部位全名器，非女主随机', () => {
    it('女性主要角色三个部位都补上真实名器（含 AI 写“无名器”的部位）', () => {
        const [npc] = 规范化社交列表([
            {
                id: 'npc_heroine_test',
                姓名: '俞月荷',
                性别: '女',
                是否主要角色: true,
                名器档案: [
                    { 部位: '小穴', 名称: '柔玉天成', 品质: '普通', 稳定描述: '穴道紧致。' },
                    { 部位: '胸部', 名称: '无名器', 品质: '无' }
                ]
            }
        ], { 合并同名: false });
        const archive = npc.名器档案 as any[];
        expect(archive).toHaveLength(3);
        for (const entry of archive) {
            expect(entry.品质).not.toBe('无');
            expect(String(entry.名称)).not.toMatch(/^无/);
        }
        // AI 已给的小穴名器保留原名称，不被兜底顶掉
        expect(archive.find((item: any) => item.部位 === '小穴').名称).toBe('柔玉天成');
    });

    it('非主要女性角色整档缺失时不生成名器档案（维持原随机策略）', () => {
        const [npc] = 规范化社交列表([
            {
                id: 'npc_side_test',
                姓名: '路人女',
                性别: '女',
                身份: '坊市散修',
                简介: '在坊市摆摊卖符的散修。',
                是否主要角色: false
            }
        ], { 合并同名: false });
        expect(npc.名器档案).toBeUndefined();
    });
});
