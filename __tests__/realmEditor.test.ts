import { describe, expect, it } from 'vitest';
import {
    删除境界分组,
    切换境界后缀风格,
    境界分组转手动提示词,
    境界数值点总数,
    新增境界分组,
    读取初始境界分组,
    调整境界小阶数,
    移动境界分组,
    重命名境界分组,
    校验境界分组,
    解析境界映射标签
} from '../utils/realmEditor';
import { 校验境界体系提示词完整性, 构建同人运行时提示词包 } from '../prompts/runtime/fandom';

const 总小阶 = (stages: ReturnType<typeof 读取初始境界分组>) => stages.reduce((sum, s) => sum + s.标签.length, 0);

describe('境界可视化编辑器', () => {
    it('都市修仙未自定义时与开局实际生效的默认母板一致，总数 26', () => {
        const stages = 读取初始境界分组('', '都市修仙');
        expect(总小阶(stages)).toBe(境界数值点总数);
        expect(stages[0].名称).toBe('开脉境');
        expect(校验境界分组(stages)).toEqual([]);
    });

    it('仙侠默认体系为炼气到合体，炼气 12 小阶', () => {
        const stages = 读取初始境界分组('', '仙侠');
        expect(stages.map((s) => s.名称)).toEqual(['炼气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体']);
        expect(stages[0].标签).toHaveLength(12);
        expect(stages[0].标签[11]).toBe('炼气圆满');
    });

    it('都市修仙改名练气筑基金丹并新增紫府，生成母板通过完整性校验', () => {
        let stages = 读取初始境界分组('', '都市修仙');
        stages = 重命名境界分组(stages, 0, '练气');
        stages = 重命名境界分组(stages, 1, '筑基');
        stages = 重命名境界分组(stages, 2, '金丹');
        // 在金丹后新增紫府
        stages = 新增境界分组(stages, 2);
        const 紫府Index = stages.findIndex((s) => s.名称 === '新境界');
        expect(紫府Index).toBe(3);
        stages = 重命名境界分组(stages, 紫府Index, '紫府');
        expect(总小阶(stages)).toBe(境界数值点总数);
        expect(校验境界分组(stages)).toEqual([]);

        const prompt = 境界分组转手动提示词(stages);
        const validation = 校验境界体系提示词完整性(prompt);
        expect(validation.ok).toBe(true);
        const labels = 解析境界映射标签(prompt);
        expect(labels).toContain('紫府');
        expect(labels?.some((label) => label.startsWith('练气'))).toBe(true);

        // 提示词层遵循：运行时提示词包的映射母板包含自定义境界
        const bundle = 构建同人运行时提示词包({ realmPrompt: prompt });
        expect(bundle.境界映射母板.mapping.map((item) => item.label)).toContain('紫府');
    });

    it('删除境界后数值点并入相邻组，总数不变', () => {
        let stages = 读取初始境界分组('', '武侠');
        const before = stages.length;
        stages = 删除境界分组(stages, 0);
        expect(stages).toHaveLength(before - 1);
        expect(总小阶(stages)).toBe(境界数值点总数);
        expect(校验境界分组(stages)).toEqual([]);
    });

    it('调整小阶数在组间转移数值点', () => {
        let stages = 读取初始境界分组('', '武侠');
        const firstBefore = stages[0].标签.length;
        stages = 调整境界小阶数(stages, 0, 1);
        expect(stages[0].标签).toHaveLength(firstBefore + 1);
        expect(总小阶(stages)).toBe(境界数值点总数);
        stages = 调整境界小阶数(stages, 0, -1);
        expect(stages[0].标签).toHaveLength(firstBefore);
        expect(总小阶(stages)).toBe(境界数值点总数);
    });

    it('切换后缀风格重新生成小阶标签', () => {
        let stages = 读取初始境界分组('', '武侠');
        stages = 切换境界后缀风格(stages, 0, '层');
        expect(stages[0].标签[0]).toBe('开脉境一层');
        stages = 切换境界后缀风格(stages, 0, '期');
        expect(stages[0].标签).toEqual(['开脉境初期', '开脉境中期', '开脉境后期', '开脉境圆满']);
    });

    it('移动境界顺序生效且不越界', () => {
        let stages = 读取初始境界分组('', '武侠');
        const firstName = stages[0].名称;
        stages = 移动境界分组(stages, 0, 1);
        expect(stages[1].名称).toBe(firstName);
        expect(移动境界分组(stages, 0, -1)).toEqual(stages);
    });

    it('空名与重名被校验拦截', () => {
        let stages = 读取初始境界分组('', '武侠');
        stages = 重命名境界分组(stages, 0, '');
        expect(校验境界分组(stages).some((e) => e.includes('未填写名称'))).toBe(true);
        stages = 读取初始境界分组('', '武侠');
        stages = 重命名境界分组(stages, 1, stages[0].名称);
        expect(校验境界分组(stages).some((e) => e.includes('重复'))).toBe(true);
    });

    it('已填写的手动提示词可回读为分组（导入/预设恢复）', () => {
        let stages = 读取初始境界分组('', '仙侠');
        stages = 新增境界分组(stages, 2);
        stages = 重命名境界分组(stages, 3, '紫府');
        const prompt = 境界分组转手动提示词(stages);
        const restored = 读取初始境界分组(prompt, '都市修仙');
        expect(restored.map((s) => s.名称)).toContain('紫府');
        expect(总小阶(restored)).toBe(境界数值点总数);
        expect(校验境界分组(restored)).toEqual([]);
    });
});
