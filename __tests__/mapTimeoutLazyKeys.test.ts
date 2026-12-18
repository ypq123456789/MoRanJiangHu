import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { 获取地图更新请求超时毫秒 } from '../hooks/useGame/mapUpdateWorkflow';

describe('地图超时跟随设置与主界面懒加载重试名单', () => {
    it('地图超时至少 120 秒，玩家调大后跟随', () => {
        expect(获取地图更新请求超时毫秒(undefined)).toBe(120000);
        expect(获取地图更新请求超时毫秒({ 游玩请求超时设置: { 首次响应超时秒: 1800, 流式空闲超时秒: 120 } })).toBe(1800000);
        expect(获取地图更新请求超时毫秒({ 游玩请求超时设置: { 首次响应超时秒: 60, 流式空闲超时秒: 60 } })).toBe(120000);
    });

    it('App 全部可重建懒组件 key 都在主界面重试名单或预热目标中', () => {
        const source = fs.readFileSync(path.join(process.cwd(), 'App.tsx'), 'utf8');
        const allKeys = [...source.matchAll(/创建可重建懒组件\('([^']+)'/g)].map(m => m[1]);
        const keysBlock = source.slice(source.indexOf('const 主界面懒加载keys'), source.indexOf('const 网络较慢或节省流量'));
        // 预热目标以组件变量引用，名单里展开 importKey；其余 key 必须显式列出
        const preheatBlock = source.slice(source.indexOf('const 桌面轻量预热目标'), source.indexOf('const 主界面懒加载keys'));
        const varToKey = new Map([...source.matchAll(/const (\w+) = 创建可重建懒组件\('([^']+)'/g)].map(m => [m[1], m[2]]));
        const preheatKeys = new Set([...preheatBlock.matchAll(/^\s+(\w+),?$/gm)].map(m => varToKey.get(m[1])).filter(Boolean));
        const uncovered = allKeys.filter(k => !preheatKeys.has(k) && !keysBlock.includes(`'${k}'`) && !new RegExp(`importKeys=\\{\\[[^\\]]*'${k}'`).test(source));
        expect(uncovered).toEqual([]);
        expect(source).toContain("'role-chat-modal'");
        expect(source).toContain("importKeys={['novel-decomposition-workbench-modal']}");
    });
});
