import { describe, expect, it } from 'vitest';
import { 规范化社交列表 } from '../hooks/useGame/stateTransforms';

const 女性档 = ['凡姿', '秀美', '佳人', '绝色', '天仙'];
const 男性档 = ['凡貌', '清朗', '俊美', '绝世', '谪仙'];

describe('姿色等级：兜底、保留与性别分档', () => {
    it('AI 未写姿色等级的女性主要角色也能获得稳定档位（且偏向高档）', () => {
        const [npc] = 规范化社交列表([
            { id: 'npc_beauty_heroine', 姓名: '俞月荷', 性别: '女', 是否主要角色: true, 身份: '俞氏宗族旁支女' }
        ], { 合并同名: false });
        const tier = (npc as any).姿色等级;
        expect(女性档).toContain(tier);
        // 主要角色兜底分布不含过低的集中：多次构造同一角色结果必须稳定
        const [again] = 规范化社交列表([
            { id: 'npc_beauty_heroine', 姓名: '俞月荷', 性别: '女', 是否主要角色: true, 身份: '俞氏宗族旁支女' }
        ], { 合并同名: false });
        expect((again as any).姿色等级).toBe(tier);
    });

    it('AI 已写合法档位时原样保留', () => {
        const [npc] = 规范化社交列表([
            { id: 'npc_beauty_kept', 姓名: '苏婉儿', 性别: '女', 姿色等级: '天仙', 身份: '圣 地 仙 子' }
        ], { 合并同名: false });
        expect((npc as any).姿色等级).toBe('天仙');
    });

    it('非法枚举值被替换为合法档位', () => {
        const [npc] = 规范化社交列表([
            { id: 'npc_beauty_bad', 姓名: '路人甲', 性别: '女', 姿色等级: '沉鱼落雁', 身份: '村口农妇' }
        ], { 合并同名: false });
        expect(女性档).toContain((npc as any).姿色等级);
        expect((npc as any).姿色等级).not.toBe('沉鱼落雁');
    });

    it('男性角色使用男性档位枚举', () => {
        const [npc] = 规范化社交列表([
            { id: 'npc_beauty_male', 姓名: '杨培强', 性别: '男', 是否主要角色: true, 身份: '外门弟子' }
        ], { 合并同名: false });
        expect(男性档).toContain((npc as any).姿色等级);
        expect(女性档).not.toContain((npc as any).姿色等级);
    });
});
