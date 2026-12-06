import { describe, expect, it } from 'vitest';
import { 归一化亲密边界档案命令键 } from '../hooks/useGame/variableCommandValidation';

describe('归一化亲密边界档案命令键', () => {
    const state = {
        社交: [
            { 姓名: '俞月荷', 好感度: 20 },
            { 姓名: '旧识', 欲望基准: 30 }
        ]
    };

    it('把模型误写的扁平路径改写成 亲密边界档案 嵌套路径', () => {
        expect(归一化亲密边界档案命令键(
            { action: 'set', key: 'gameState.社交[0].基准矜持度', value: 70 },
            state
        )).toEqual({ action: 'set', key: 'gameState.社交[0].亲密边界档案.基准矜持度', value: 70 });

        expect(归一化亲密边界档案命令键(
            { action: 'set', key: 'gameState.社交[0].ASD基准值', value: 55 },
            state
        ).key).toBe('gameState.社交[0].亲密边界档案.ASD基准值');
    });

    it('已有 NPC 把同名字段当顶层字段使用时尊重既有用法，不改写', () => {
        expect(归一化亲密边界档案命令键(
            { action: 'set', key: 'gameState.社交[1].欲望基准', value: 40 },
            state
        ).key).toBe('gameState.社交[1].欲望基准');
    });

    it('非档案子字段与嵌套路径保持原样', () => {
        const nested = { action: 'set' as const, key: 'gameState.社交[0].亲密边界档案.基准矜持度', value: 70 };
        expect(归一化亲密边界档案命令键(nested, state)).toBe(nested);
        const other = { action: 'set' as const, key: 'gameState.社交[0].心情指数', value: 1 };
        expect(归一化亲密边界档案命令键(other, state)).toBe(other);
    });
});
