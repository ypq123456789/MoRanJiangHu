import { describe, expect, it } from 'vitest';
import { 构建最近开局配置持久化, 解析最近开局配置持久化 } from '../utils/openingConfigPersistence';

describe('最近开局配置持久化（刷新恢复快速重开参数）', () => {
    it('阶段失败后保存、刷新恢复，建角与设想不丢', () => {
        const saved = 构建最近开局配置持久化({
            worldConfig: { 题材: '都市修仙' },
            charData: { 姓名: '测试', 背景: '夜市摊主' },
            openingConfig: { 题材模式: '都市修仙', runtimeSnapshot: { openingExtraRequirement: '多境界' } },
            openingStreaming: true,
            openingExtraPrompt: '开局设想文本'
        });
        expect(saved).not.toBeNull();
        // 模拟刷新：JSON 往返后解析
        const restored = 解析最近开局配置持久化(JSON.parse(JSON.stringify(saved)));
        expect(restored?.charData.姓名).toBe('测试');
        expect(restored?.openingExtraPrompt).toBe('开局设想文本');
        expect((restored?.openingConfig as any)?.runtimeSnapshot?.openingExtraRequirement).toBe('多境界');
        expect(restored?.openingStreaming).toBe(true);
    });
    it('无效/清空数据不恢复', () => {
        expect(解析最近开局配置持久化(null)).toBeNull();
        expect(解析最近开局配置持久化({})).toBeNull();
        expect(构建最近开局配置持久化(null)).toBeNull();
    });
});
