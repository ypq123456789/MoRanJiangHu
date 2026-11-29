// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { formatGameDateTimeTraditional, formatGameTime24hTooltip } from '../utils/gameTimeFormat';
import { ActSolution, WorldTiers } from '../components/features/World/WorldSpoilers';
import {
    规范化功法装配,
    装配功法到槽位,
    卸下功法槽位,
    计算功法数值明细,
    计算角色战斗面板属性,
    研习功法一步,
    突破功法重数,
    获取功法数值悬浮说明
} from '../utils/cultivationSystem';
import { 检测移动目的地冲突 } from '../utils/travelConflict';
import { 创建开局门派状态 } from '../hooks/useGame/storyState';
import { 构建初始伙伴NPC } from '../utils/openingCompanion';

describe('时间格式、防剧透、功法数值与门派防冲突综合测试', () => {
    it('任务大限与标题时间口径一致，并提供24小时制悬浮说明', () => {
        expect(formatGameDateTimeTraditional('1:01:02:12:00')).toBe('1年01月02日 午时 · 初刻');
        expect(formatGameTime24hTooltip('342:05:14:18:30')).toContain('24小时制：18:30');
        expect(formatGameTime24hTooltip('342:05:14:18:30')).toContain('342年05月14日 酉时 · 正刻');
    });

    it('世界总纲破局方向与天地空间阶梯采用天机不可泄露长按显示、松开即隐', () => {
        vi.useFakeTimers();
        render(
            <div>
                <ActSolution act={{ 幕次: 1, 阶段名称: '困兽临川', 核心冲突: '试炼', 主角目标与破局路径: '先取路引再破矿难' } as any} />
                <WorldTiers tiers={[{ 层级序号: 1, 层级名称: '凡俗界', 典型区域: ['临川镇'], 准入壁垒: '无', 核心资源与垄断者: '灵石', 主要压迫冲突: '灵债' }] as any} />
            </div>
        );

        expect(screen.getAllByText('天机不可泄露').length).toBe(2);
        const btn = screen.getByRole('button', { name: '长按查看第 1 幕破局方向' });
        fireEvent.mouseDown(btn);
        act(() => {
            vi.advanceTimersByTime(400);
        });
        expect(btn.getAttribute('aria-expanded')).toBe('true');
        fireEvent.mouseUp(btn);
        expect(btn.getAttribute('aria-expanded')).toBe('false');
        vi.useRealTimers();
    });

    it('功法槽位、数值加成、研习突破与主角/同道面板攻防自洽一致', () => {
        const innerArt: any = {
            ID: 'art_1',
            名称: '青崖养息功',
            类型: '内功',
            品质: '凡品',
            当前重数: 1,
            最高重数: 10,
            当前熟练度: 80,
            升级经验: 100,
            基础伤害: 3,
            加成属性: '根骨',
            加成系数: 0.45,
            内力系数: 0.17,
            消耗类型: '灵力',
            消耗数值: 8,
            被动修正: [{ 属性名: '根骨', 数值: 2, 类型: '百分比' }]
        };
        const outerArt: any = {
            ID: 'art_2',
            名称: '青崖入门腿法',
            类型: '外功',
            品质: '凡品',
            当前重数: 1,
            最高重数: 10,
            当前熟练度: 0,
            升级经验: 100,
            基础伤害: 8,
            加成属性: '力量',
            加成系数: 0.6,
            内力系数: 0.2,
            消耗类型: '内力',
            消耗数值: 8,
            被动修正: []
        };

        const slots = 规范化功法装配([innerArt, outerArt]);
        expect(slots.主修心法).toBe('art_1');
        expect(slots.外功招式).toContain('art_2');

        const detail = 计算功法数值明细(innerArt, '主修心法');
        expect(detail.灵力上限).toBeGreaterThan(0);
        expect(detail.大成加成描述).toContain('大成');
        expect(detail.圆满特效描述).toContain('圆满');
        expect(获取功法数值悬浮说明('被动修正', innerArt, { 根骨: 5 } as any, innerArt.被动修正[0])).toContain('提升防御力');

        const baseAttrs = { 力量: 5, 敏捷: 5, 体质: 5, 根骨: 5, 悟性: 5, 福源: 5, 境界层级: 1 };
        const protagonistPanel = 计算角色战斗面板属性(baseAttrs);
        const companion = 构建初始伙伴NPC({
            初始伙伴: { enabled: true, 姓名: '俞月荷', 性别: '女', 力量: 5, 敏捷: 5, 体质: 5, 根骨: 5, 悟性: 5, 福源: 5 }
        } as any);
        expect(companion).toBeTruthy();
        expect(protagonistPanel.攻击力).toBe(companion!.攻击力);
        expect(protagonistPanel.防御力).toBe(companion!.防御力);
        expect(protagonistPanel.攻击力).toBeGreaterThan(0);

        const charWithArts: any = { ...baseAttrs, 当前精力: 50, 功法列表: [innerArt, outerArt], 功法装配: slots };
        const practiced = 研习功法一步(charWithArts, 'art_1');
        expect(practiced.ok).toBe(true);
        expect(practiced.nextCharacter?.当前精力).toBe(40);
        expect(practiced.nextCharacter?.功法列表[0].当前熟练度).toBe(100);

        const broken = 突破功法重数(practiced.nextCharacter!, 'art_1');
        expect(broken.ok).toBe(true);
        expect(broken.nextCharacter?.功法列表[0].当前重数).toBe(2);

        const reEquip = 装配功法到槽位([innerArt, outerArt], slots, innerArt, '辅修心法');
        expect(reEquip.ok).toBe(true);
        expect(reEquip.slots.辅修心法).toContain('art_1');

        const emptied = 卸下功法槽位(卸下功法槽位(slots, innerArt), outerArt);
        const keptEmpty = 规范化功法装配([innerArt, outerArt], emptied);
        expect(keptEmpty.主修心法).toBeNull();
        expect(keptEmpty.外功招式).toEqual([]);
    });

    it('藏经阁典籍无脱戏模板文案，且门派月俸非通胀化', () => {
        const sect = 创建开局门派状态({
            是否加入门派: true,
            门派名称: '青崖真宫',
            门派职位: '杂役弟子'
        }, '仙侠');
        expect(JSON.stringify(sect.藏经阁列表)).not.toContain('青云模板');
        expect(sect.月俸规则?.基础俸禄).toBeLessThanOrEqual(50);
        expect(sect.月俸规则?.规模系数).toBeLessThanOrEqual(0.1);
    });

    it('输入栏能识别相互冲突的多个移动目的地', () => {
        expect(检测移动目的地冲突('前往【青崖真宫】').hasConflict).toBe(false);
        const conflict = 检测移动目的地冲突('前往【青崖真宫】\n去往苍梧城采购灵石');
        expect(conflict.hasConflict).toBe(true);
        expect(conflict.destinations).toEqual(['青崖真宫', '苍梧城采购灵石']);
    });
});
