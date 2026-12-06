import { describe, expect, it } from 'vitest';
import {
    获取题材风味档案,
    构建题材命名与风味规范提示词
} from '../utils/topicFlavorProfiles';
import {
    构建预设图物品清单文本,
    构建预设图基础衣着清单文本,
    构建预设图物品优先提示词
} from '../prompts/runtime/presetItemNames';
import { 获取世界观生成系统提示词 } from '../prompts/runtime/worldGeneration';
import { 构建功法体系协议文本 } from '../prompts/stats/kungfu';
import { 构建题材模式提示词 } from '../prompts/runtime/openingConfig';
import { 获取开场初始化任务提示词 } from '../prompts/runtime/opening';

describe('P0 题材风味与原生态提示词分池系统', () => {
    it('仙侠预设：物品池优先仙侠法袍/飞剑/丹药/符箓并剔除现代末日西幻物品，基础衣着优先青云法袍与避尘靴', () => {
        const config = { 题材模式: '仙侠' } as const;
        const flavor = 获取题材风味档案(config);
        expect(flavor.group).toBe('xianxia');

        const 清单 = 构建预设图物品清单文本(config);
        expect(清单).toContain('青云法袍');
        expect(清单).toContain('避尘靴');
        expect(清单).toContain('青竹飞剑');
        expect(清单).toContain('引气丹');
        expect(清单).toContain('火球符');
        expect(清单).toContain('炼气诀');
        expect(清单).not.toContain('手枪');
        expect(清单).not.toContain('压缩饼干');
        expect(清单).not.toContain('橡木法杖');

        const 基础衣着 = 构建预设图基础衣着清单文本(config);
        expect(基础衣着).toContain('青云法袍');
        expect(基础衣着).toContain('避尘靴');

        const 物品引导 = 构建预设图物品优先提示词(config);
        expect(物品引导).toContain('仙侠世界专属分池');

        const 功法协议 = 构建功法体系协议文本(config);
        expect(功法协议).toContain('法诀');
        expect(功法协议).toContain('剑诀');
        expect(功法协议).toContain('术法');
        expect(功法协议).toContain('灵力');
        expect(功法协议).toContain('神识');
        expect(功法协议).toContain('严禁给炼气/筑基修士默认生成武侠拳脚棍棒类「外功」');

        const 世界观提示词 = 获取世界观生成系统提示词({ 生成世界基底: true } as any, config as any);
        expect(世界观提示词).toContain('当前题材原生态世界观主轴：仙侠');
        expect(世界观提示词).toContain('正道仙宗、剑道大阁、修真世家');
        expect(世界观提示词).not.toContain('把能力边界收束在非仙侠');

        const 开场任务 = 获取开场初始化任务提示词(undefined, config);
        expect(开场任务).toContain('玄衡仙宗');
        expect(开场任务).toContain('严禁出现武侠镖局/匪帮/山庄');
    });

    it('西方奇幻预设：物品与功法原生西幻化，不包含丹药/飞剑/粗布青衫', () => {
        const config = { 题材模式: '西方奇幻' } as const;
        const 清单 = 构建预设图物品清单文本(config);
        expect(清单).toContain('骑士长剑');
        expect(清单).toContain('橡木法杖');
        expect(清单).toContain('兜帽披风');
        expect(清单).toContain('治疗药水');
        expect(清单).not.toContain('引气丹');
        expect(清单).not.toContain('青竹飞剑');
        expect(清单).not.toContain('粗布青衫');

        const 功法协议 = 构建功法体系协议文本(config);
        expect(功法协议).toContain('魔法');
        expect(功法协议).toContain('战技');
        expect(功法协议).toContain('祷言');

        const 题材提示 = 构建题材模式提示词(config as any);
        expect(题材提示).toContain('西方奇幻专属起名与风味约束');
        expect(题材提示).toContain('骑士团 / 法师塔');
    });

    it('末日丧尸预设：物品与风味原生末日生存化，剔除古代长衫、飞剑与丹药', () => {
        const config = { 题材模式: '末日丧尸' } as const;
        const 清单 = 构建预设图物品清单文本(config);
        expect(清单).toContain('战术背心');
        expect(清单).toContain('作战靴');
        expect(清单).toContain('手枪');
        expect(清单).toContain('压缩饼干');
        expect(清单).toContain('急救包');
        expect(清单).not.toContain('粗布青衫');
        expect(清单).not.toContain('青竹飞剑');
        expect(清单).not.toContain('筑基丹');

        const 规范 = 构建题材命名与风味规范提示词(config);
        expect(规范).toContain('营地 / 避难所');
    });

    it('无限流预设：优先轮回腕表与现代武装，保留经典小队命名规范', () => {
        const config = { 题材模式: '无限流' } as const;
        const 清单 = 构建预设图物品清单文本(config);
        expect(清单).toContain('轮回者腕表');
        expect(清单).toContain('手枪');
        expect(清单).not.toContain('粗布青衫');

        const 世界观提示词 = 获取世界观生成系统提示词(undefined, config as any);
        expect(世界观提示词).toContain('中洲队');
        expect(世界观提示词).toContain('主神空间');
    });
});
