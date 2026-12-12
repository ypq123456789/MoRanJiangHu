import { describe, expect, it } from 'vitest';
import { 过滤无关变量修改命令 } from '../hooks/useGame/variableEditState';
import { 构建变量修改任务指引 } from '../prompts/runtime/variableModel';
import { 构建http本地服务提示, 是http局域网地址 } from '../utils/httpLocalServiceHint';

describe('修改变量最小改动护栏', () => {
    it('银两+1 时剔除顺带的时间/生理状态改动', () => {
        const commands = [
            { action: 'add', key: '角色.金钱.银子', value: 1 },
            { action: 'set', key: '环境.时间', value: '842:9:14:6:0' },
            { action: 'sub', key: '角色.当前精力', value: 5 },
            { action: 'sub', key: '角色.当前饱腹', value: 3 },
            { action: 'sub', key: '角色.当前口渴', value: 2 }
        ] as any[];
        const result = 过滤无关变量修改命令('请把我的银两增加1两，其他变量不要改动。', commands);
        expect(result.commands.map(c => c.key)).toEqual(['角色.金钱.银子']);
        expect(result.rejectedPaths).toHaveLength(4);
    });

    it('玩家明确要求时放行对应字段', () => {
        const commands = [
            { action: 'set', key: '环境.时间', value: '842:9:15:7:0' },
            { action: 'set', key: '角色.当前饱腹', value: 100 },
            { action: 'sub', key: '角色.当前口渴', value: 2 }
        ] as any[];
        const result = 过滤无关变量修改命令('把时间改到次日清晨，饱腹拉满', commands);
        expect(result.commands.map(c => c.key)).toEqual(['环境.时间', '角色.当前饱腹']);
        expect(result.rejectedPaths).toEqual(['角色.当前口渴']);
    });

    it('任务指引明确禁止顺带推进时间/生理状态', () => {
        const guide = 构建变量修改任务指引();
        expect(guide).toContain('严禁顺带推进');
        expect(guide).toContain('环境.时间');
    });
});

describe('http 本地服务混合内容提示', () => {
    it('https 页面 + http 局域网地址给出明确提示', () => {
        const hint = 构建http本地服务提示('http://192.168.1.23:11434/v1', 'https:');
        expect(hint).toContain('混合内容');
        expect(hint).toContain('http://localhost:11434');
        expect(hint).toContain('APK');
        expect(是http局域网地址('http://192.168.1.23:11434/v1')).toBe(true);
    });

    it('localhost 给 CORS 提示而非拦截提示', () => {
        const hint = 构建http本地服务提示('http://localhost:11434/v1', 'https:');
        expect(hint).toContain('CORS');
        expect(是http局域网地址('http://localhost:11434/v1')).toBe(false);
    });

    it('https 接口或 http 页面不提示', () => {
        expect(构建http本地服务提示('https://api.openai.com/v1', 'https:')).toBe('');
        expect(构建http本地服务提示('http://192.168.1.23:11434/v1', 'http:')).toBe('');
    });
});

describe('CodeRabbit 修复回归', () => {
    it('gameState. 前缀路径同样拦截', () => {
        const r = 过滤无关变量修改命令('银两加1，其他不要改', [
            { action: 'sub', key: 'gameState.角色.当前精力', value: 5 },
            { action: 'add', key: '角色.金钱.银子', value: 1 }
        ] as any[]);
        expect(r.commands).toHaveLength(1);
        expect(r.rejectedPaths).toEqual(['gameState.角色.当前精力']);
    });
    it('否定要求不算授权', () => {
        const r = 过滤无关变量修改命令('银两加1，精力不要改', [
            { action: 'sub', key: '角色.当前精力', value: 5 }
        ] as any[]);
        expect(r.commands).toHaveLength(0);
    });
    it('繁体要求可授权', () => {
        const r = 过滤无关变量修改命令('把飽腹設為100', [
            { action: 'set', key: '角色.当前饱腹', value: 100 }
        ] as any[]);
        expect(r.commands).toHaveLength(1);
    });
});
