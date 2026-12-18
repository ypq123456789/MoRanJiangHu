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
import { 获取境界配置, 获取境界层级, 合并存档境界母板配置 } from '../utils/realmConfig';
import { 创建境界分组 } from '../utils/realmEditor';
import { 检测NPC境界回退风险命令 } from '../utils/npcRealmRegressionGuard';

const 总小阶 = (stages: ReturnType<typeof 读取初始境界分组>) => stages.reduce((sum, s) => sum + s.标签.length, 0);

describe('境界可视化编辑器', () => {
    it('都市修仙/灵气复苏未自定义时默认修真体系，不回退武侠母板', () => {
        for (const mode of ['都市修仙', '灵气复苏'] as const) {
            const stages = 读取初始境界分组('', mode);
            expect(总小阶(stages)).toBe(境界数值点总数);
            expect(stages.map((stage) => stage.名称)).toEqual(['炼气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体']);
            expect(校验境界分组(stages)).toEqual([]);
        }
    });

    it('仙侠默认体系为炼气到合体，炼气 12 小阶', () => {
        const stages = 读取初始境界分组('', '仙侠');
        expect(stages.map((s) => s.名称)).toEqual(['炼气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体']);
        expect(stages[0].标签).toHaveLength(12);
        expect(stages[0].标签[11]).toBe('炼气圆满');
    });

    it('都市修仙改名并新增紫府，生成母板通过完整性校验且名称全区块同步', () => {
        let stages = 读取初始境界分组('', '都市修仙');
        stages = 重命名境界分组(stages, 0, '练气');
        stages = 重命名境界分组(stages, 1, '筑基');
        stages = 重命名境界分组(stages, 2, '金丹');
        // 在金丹后新增紫府
        stages = 新增境界分组(stages, 2);
        const 紫府Index = stages.findIndex((s) => s.名称 === '新境界');
        expect(紫府Index).toBe(3);
        stages = 重命名境界分组(stages, 紫府Index, '紫府');
        // 标签与数值解耦：新增境界不再吃别组小阶，总数可超过 26。
        expect(总小阶(stages)).toBe(境界数值点总数 + 1);
        expect(校验境界分组(stages)).toEqual([]);

        const prompt = 境界分组转手动提示词(stages, { 题材模式: '都市修仙' });
        const validation = 校验境界体系提示词完整性(prompt);
        expect(validation.ok).toBe(true);
        const labels = 解析境界映射标签(prompt);
        expect(labels).toContain('紫府');
        expect(labels?.some((label) => label.startsWith('练气'))).toBe(true);
        // 九阶命名/终点/阶段推进与映射同步，不再残留武侠默认名与硬边界
        expect(prompt).toContain('紫府');
        expect(prompt).not.toContain('开脉境');
        expect(prompt).not.toContain('凡俗武道');

        // 提示词层遵循：运行时提示词包的映射母板包含自定义境界
        const bundle = 构建同人运行时提示词包({ realmPrompt: prompt });
        expect(bundle.境界映射母板.mapping.map((item) => item.label)).toContain('紫府');
    });

    it('删除境界只删本组，不影响其他境界小阶', () => {
        let stages = 读取初始境界分组('', '武侠');
        const before = stages.length;
        const secondLabels = [...stages[1].标签];
        stages = 删除境界分组(stages, 0);
        expect(stages).toHaveLength(before - 1);
        expect(stages[0].标签).toEqual(secondLabels);
        expect(校验境界分组(stages)).toEqual([]);
        const prompt = 境界分组转手动提示词(stages);
        expect(校验境界体系提示词完整性(prompt).ok).toBe(true);
    });

    it('调整小阶数只增减本组，前中后圆满不被吃掉', () => {
        let stages = 读取初始境界分组('', '仙侠');
        const 筑基Before = [...stages[1].标签];
        stages = 调整境界小阶数(stages, 0, 1);
        expect(stages[1].标签).toEqual(筑基Before);
        expect(stages[1].标签).toEqual(['筑基初期', '筑基中期', '筑基后期', '筑基圆满']);
        stages = 新增境界分组(stages, 1);
        expect(stages[1].标签).toEqual(筑基Before);
        expect(校验境界分组(stages)).toEqual([]);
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
        expect(总小阶(restored)).toBe(境界数值点总数 + 1);
        expect(校验境界分组(restored)).toEqual([]);
    });

    it('现代都市等题材默认映射可解析，不回退武侠分组', () => {
        const stages = 读取初始境界分组('', '现代都市');
        expect(stages[0].名称).toBe('普通人');
        expect(总小阶(stages)).toBe(境界数值点总数);
        const apocalypse = 读取初始境界分组('', '末日丧尸');
        expect(apocalypse[0].名称).toBe('幸存者');
    });

    it('导入完整提示词后只改一个境界名，保留原能力规则与硬边界且同步旧名', () => {
        let stages = 读取初始境界分组('', '仙侠');
        const original = 境界分组转手动提示词(stages, { 题材模式: '仙侠' })
            .replace('【题材硬边界】', '【题材硬边界】\n- 自定义硬边界：炼气期不得御剑，筑基后才可短时御器。\n【自定义宗门规则】\n- 炼气弟子每月领取三枚灵石。');
        stages = 重命名境界分组(stages, 0, '引气');
        const prompt = 境界分组转手动提示词(stages, { 原提示词: original, 题材模式: '仙侠' });
        expect(校验境界体系提示词完整性(prompt).ok).toBe(true);
        expect(prompt).toContain('自定义硬边界：引气期不得御剑');
        expect(prompt).toContain('【自定义宗门规则】');
        expect(prompt).toContain('引气弟子每月领取三枚灵石');
        expect(prompt).not.toContain('炼气一层');
    });

    it('仙侠默认改名不生成武侠硬边界', () => {
        let stages = 读取初始境界分组('', '仙侠');
        stages = 重命名境界分组(stages, 0, '引气');
        const prompt = 境界分组转手动提示词(stages, { 题材模式: '仙侠' });
        expect(prompt).not.toContain('凡俗武道');
        expect(prompt).not.toContain('开脉境');
        expect(校验境界体系提示词完整性(prompt).ok).toBe(true);
    });

    it('都市修仙境界配置为修真体系，老存档旧名仍可解析', () => {
        const cfg = 获取境界配置('都市修仙');
        expect(cfg.levelNames[0]).toBe('炼气一层');
        expect(cfg.levelNames).toContain('筑基初期');
        expect(获取境界层级('开脉境四重', cfg)).toBe(4);
        expect(获取境界层级('通玄圆满', cfg)).toBe(24);
        expect(获取境界层级('普通人四阶', cfg)).toBe(4);
        expect(获取境界层级('紫府', cfg)).toBe(21);
        const bundle = 构建同人运行时提示词包({ openingConfig: { 题材模式: '都市修仙' } as any });
        expect(bundle.境界映射母板.mapping[0].label).toBe('炼气一层');
        expect(bundle.境界母板补丁).not.toContain('开脉境一重');
    });

    it('jyj 式约 20 境×前中后圆满：标签全保留、母板校验通过、层级查询正确', () => {
        const names = ['炼体', '引气', '练气', '凝神', '紫府', '筑基', '凝丹', '结丹', '金丹', '碎丹',
            '凝婴', '元婴', '碎婴', '分神', '化神', '炼虚', '合体', '大乘', '渡劫', '散仙'];
        const stages = names.map((name) => 创建境界分组(name, '期', 4));
        expect(总小阶(stages)).toBe(80);
        expect(校验境界分组(stages)).toEqual([]);
        for (const stage of stages) {
            expect(stage.标签).toEqual([
                `${stage.名称}初期`, `${stage.名称}中期`, `${stage.名称}后期`, `${stage.名称}圆满`
            ]);
        }
        const prompt = 境界分组转手动提示词(stages, { 题材模式: '都市修仙' });
        expect(校验境界体系提示词完整性(prompt).ok).toBe(true);
        // 母板 26 锚点齐全且 80 标签全在
        const labels = 解析境界映射标签(prompt);
        expect(labels).toHaveLength(80);
        expect(labels).toContain('碎丹后期');
        expect(labels).toContain('散仙圆满');
        // 回读分组不丢境界
        const restored = 读取初始境界分组(prompt, '都市修仙');
        expect(restored.map((stage) => stage.名称)).toEqual(names);
        expect(总小阶(restored)).toBe(80);
        // 运行时提示词包保留全部标签（归一化不折叠同锚点）
        const bundle = 构建同人运行时提示词包({ realmPrompt: prompt });
        expect(bundle.境界映射母板.mapping.map((item) => item.label)).toContain('碎丹后期');
        expect(new Set(bundle.境界映射母板.mapping.map((item) => item.level)).size).toBe(26);
        // 按存档母板自定义标签查层级：单调且首尾锚点正确
        const cfg = 合并存档境界母板配置(获取境界配置('都市修仙'), prompt);
        expect(获取境界层级('炼体初期', cfg)).toBe(1);
        expect(获取境界层级('散仙圆满', cfg)).toBe(43);
        const 碎丹 = 获取境界层级('碎丹后期', cfg);
        const 金丹 = 获取境界层级('金丹圆满', cfg);
        const 凝婴 = 获取境界层级('凝婴初期', cfg);
        expect(碎丹).toBeGreaterThanOrEqual(金丹);
        expect(凝婴).toBeGreaterThanOrEqual(碎丹);
        expect(碎丹).toBeGreaterThan(1);
        expect(碎丹).toBeLessThan(43);
        // NPC 回退守卫按自定义标签锚点判断：碎丹后期被写回炼体初期应拦截。
        const issues = 检测NPC境界回退风险命令(
            [{ action: 'set', key: '社交[0].境界', value: '炼体初期' }] as any,
            [{ id: 'npc_1', 姓名: '测试NPC', 境界: '碎丹后期', 境界层级: 碎丹 }] as any,
            { logs: [{ sender: '旁白', text: '测试NPC继续赶路。' }], tavern_commands: [] } as any,
            cfg
        );
        expect(issues).toHaveLength(1);
    });

    it('CodeRabbit 回归：锚点不全/轴外数值不合并，完整母板一两个标签合法', () => {
        const base = 获取境界配置('都市修仙');
        const incomplete = '【境界映射母板】\n1 => 甲\n2 => 乙\n3 => 丙';
        expect(合并存档境界母板配置(base, incomplete)).toBe(base);
        const axis = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,24,27,33,43];
        const offAxis = '【境界映射母板】\n' + axis.map((l) => `${l} => 甲`).join('\n') + '\n99 => 乙';
        expect(合并存档境界母板配置(base, offAxis)).toBe(base);
        const twoLabels = '【境界映射母板】\n' + axis.map((l, i) => `${l} => ${i < 13 ? '凡人' : '仙人'}`).join('\n');
        const cfg = 合并存档境界母板配置(base, twoLabels);
        expect(cfg.customLevelNames).toEqual(['凡人', '仙人']);
        expect(获取境界层级('仙人', cfg)).toBe(14);
    });

    it('CodeRabbit 回归：标签少于 26 时九阶命名范围与映射行一致', () => {
        const stages = ['甲境', '乙境', '丙境'].map((name) => 创建境界分组(name, '无', 1));
        const prompt = 境界分组转手动提示词(stages, { 题材模式: '武侠' });
        expect(prompt).toContain('甲境（`1~9`）');
        expect(prompt).toContain('乙境（`10~18`）');
        expect(prompt).toContain('丙境（`19~43`）');
    });

    it('CodeRabbit 回归：200 上限按每境计，51 境×4 小阶合法；27 小阶阿拉伯后缀回读不拆组', () => {
        const many = Array.from({ length: 51 }, (_, i) => 创建境界分组(`境界${i + 1}号`, '期', 4));
        expect(校验境界分组(many)).toEqual([]);
        const big = [创建境界分组('炼气', '重', 27)];
        expect(big[0].标签[26]).toBe('炼气27重');
        const prompt = 境界分组转手动提示词(big, { 题材模式: '仙侠' });
        const restored = 读取初始境界分组(prompt, '仙侠');
        expect(restored).toHaveLength(1);
        expect(restored[0].名称).toBe('炼气');
        expect(restored[0].标签).toHaveLength(27);
    });
});
