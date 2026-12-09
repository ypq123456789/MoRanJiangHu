// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SocialModal from '../components/features/Social/SocialModal';
import KungfuModal from '../components/features/Kungfu/KungfuModal';
import MobileKungfuModal from '../components/features/Kungfu/MobileKungfuModal';
import SectModal from '../components/features/Sect/SectModal';
import MobileSect from '../components/features/Sect/MobileSect';
import { 识别组织题材风格 } from '../utils/sectLibrary';
import { 构建功法法门参数视图, 获取功法数值悬浮说明 } from '../utils/cultivationSystem';
import { 规范化社交列表, 设置默认技艺运行时配置 } from '../hooks/useGame/stateTransforms';
import { 构建初始伙伴NPC } from '../utils/openingCompanion';
import { IntimacyBoundaryArchiveCard } from '../components/features/Social/IntimacyBoundaryArchiveCard';

afterEach(() => {
    cleanup();
    设置默认技艺运行时配置('武侠');
});

describe('SocialModal tabbed layout & mingqi consistency', () => {
    it('uses full-width tabbed dossier layout and hides extension tabs on minor characters', () => {
        const social = 规范化社交列表([
            {
                id: 'npc_yuehe',
                姓名: '俞月荷',
                性别: '女',
                年龄: 26,
                是否主要角色: true,
                简介: '玄衡仙宗外门弟子，自幼与主角相识。',
                外貌描写: '眉眼清亮沉静，黑发束成利落马尾。',
                胸部描述: '无对应名器：双峰饱满坚挺且弹性十足，虽常被劲装束缚却曲线分明。',
                小穴描述: '名器标签：玉涡·含羞草。未经人事的处子幽穴。',
                屁穴描述: '名器标签：金钱眼。括约肌极具韧性。',
                名器档案: [
                    { 部位: '胸部', 名称: '无对应名器', 品质: '无' },
                    { 部位: '小穴', 名称: '玉涡·含羞草', 品质: '普通' },
                    { 部位: '屁穴', 名称: '金钱眼', 品质: '普通' }
                ]
            },
            {
                id: 'npc_luren',
                姓名: '张三',
                性别: '男',
                年龄: 31,
                是否主要角色: false,
                简介: '杂物坊伙计。'
            }
        ], { 合并同名: false });

        render(
            <SocialModal
                socialList={social as any}
                nsfwEnabled
                playerName="杨培强"
                onClose={vi.fn()}
            />
        );

        // 默认选中俞月荷，停留在通用档案，不直接占屏渲染绝世容颜/香闺密档正文
        expect(screen.getByRole('tab', { name: '通用档案' }).getAttribute('aria-selected')).toBe('true');
        expect(screen.getByText('人物生平')).toBeTruthy();
        expect(screen.queryByText('女性扩展档案待激活')).toBeNull();
        expect(screen.queryByText(/未经人事的处子幽穴/)).toBeNull();

        // 切换到绝世容颜选项卡
        fireEvent.click(screen.getByRole('tab', { name: '绝世容颜' }));
        expect(screen.getByText(/眉眼清亮沉静/)).toBeTruthy();

        // 切换到香闺密档选项卡：女主三部位都显示真实名器（新策略不再保留「无对应名器」），
        // 且名器名称是稳定生成的标签，不是截取的描述正文
        fireEvent.click(screen.getByRole('tab', { name: '香闺密档' }));
        expect(screen.queryByText('无对应名器')).toBeNull();
        expect(screen.getByText('玉涡·含羞草')).toBeTruthy();
        expect(screen.getByText('金钱眼')).toBeTruthy();
        expect(screen.getByText(/^(?:玉骨凝香|玲珑柔韵|雪肌蕴灵)$/u)).toBeTruthy();

        // 切换到私密图调试选项卡
        fireEvent.click(screen.getByRole('tab', { name: /私密图调试/ }));
        expect(screen.getByText(/私密图调试面板 — 俞月荷/)).toBeTruthy();

        // 切换到普通男性路人后，仅保留通用档案与调试入口，自动回落至通用档案
        fireEvent.click(screen.getByText('张三'));
        expect(screen.queryByRole('tab', { name: '绝世容颜' })).toBeNull();
        expect(screen.queryByRole('tab', { name: '香闺密档' })).toBeNull();
        expect(screen.getByText('杂物坊伙计。')).toBeTruthy();
    });
});

describe('Kungfu resource consistency (灵力 vs 内力) and max-stage preview toggle', () => {
    const xianxiaChar: any = {
        姓名: '杨培强',
        境界: '炼气一层',
        境界层级: 2,
        当前灵力: 84,
        最大灵力: 94,
        力量: 5,
        敏捷: 5,
        体质: 5,
        根骨: 5,
        悟性: 5,
        功法装配: {
            主修心法: 'Skill001',
            辅修心法: [],
            外功招式: ['Skill002'],
            身法遁法: null
        }
    };

    const palmSkill: any = {
        ID: 'Skill002',
        名称: '青石推掌',
        类型: '外功',
        品质: '凡品',
        当前重数: 1,
        最高重数: 3,
        当前熟练度: 15,
        升级经验: 100,
        消耗类型: '内力', // 模拟 AI 按旧习惯写成内力的外功
        消耗数值: 8,
        基础伤害: 12,
        加成属性: '力量',
        加成系数: 1.1,
        内力系数: 0.4,
        描述: '宗门入门外功掌法，发力干脆，常用于破障或近身退敌。'
    };

    it('normalizes mixed 内力 to 灵力 in xianxia cultivation mode while keeping 武侠 on 内力', () => {
        const xianxiaParam = 构建功法法门参数视图(palmSkill, xianxiaChar, '外功招式', '灵力');
        expect(xianxiaParam.cards[2].label).toBe('灵力催动');
        expect(xianxiaParam.cards[2].sub).toContain('8灵力');
        expect(xianxiaParam.cadenceItems.find((item) => item.label === '施展消耗')?.value).toBe('8 灵力');
        expect(xianxiaParam.finalFormulaNote).toContain('灵力催动');
        expect(xianxiaParam.finalFormulaNote).not.toContain('内力催动');

        const tooltip = 获取功法数值悬浮说明('消耗数值', palmSkill, xianxiaChar, undefined, '灵力');
        expect(tooltip).toContain('8 点灵力');
        expect(tooltip).not.toContain('内力');

        const wuxiaChar: any = { 姓名: '郭少侠', 境界: '三流后期', 力量: 5 };
        const wuxiaParam = 构建功法法门参数视图(palmSkill, wuxiaChar, '外功招式', '内力');
        expect(wuxiaParam.cards[2].label).toBe('内力催动');
        expect(wuxiaParam.cadenceItems.find((item) => item.label === '施展消耗')?.value).toBe('8 内力');
    });

    it('renders unified 灵力 labels in KungfuModal and MobileKungfuModal and shows max purple bonus only on max stage hover/click', () => {
        const { unmount } = render(
            <KungfuModal
                skills={[palmSkill]}
                character={xianxiaChar}
                topicMode="仙侠"
                onClose={vi.fn()}
            />
        );

        expect(screen.getByText('灵力催动')).toBeTruthy();
        expect(screen.getByText('8 灵力')).toBeTruthy();
        expect(screen.queryByText(/内力催动/)).toBeNull();
        expect(screen.queryByText(/8 内力/)).toBeNull();

        // 默认在第 1 层，不应常驻展示第 3 层圆满条
        expect(screen.queryByText(/满级紫阶神通 · 招意圆融/)).toBeNull();
        // 点击第 3 层圆满后显示圆满紫阶神通说明
        fireEvent.click(screen.getByRole('button', { name: /3层·极/ }));
        expect(screen.getByText(/满级紫阶神通 · 招意圆融/)).toBeTruthy();
        // 切回第 1 层后圆满说明收起
        fireEvent.click(screen.getByRole('button', { name: /^1层/ }));
        expect(screen.queryByText(/满级紫阶神通 · 招意圆融/)).toBeNull();
        unmount();

        render(
            <MobileKungfuModal
                skills={[palmSkill]}
                character={xianxiaChar}
                topicMode="仙侠"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('灵力催动')).toBeTruthy();
        expect(screen.getByText(/施展消耗: 8 灵力/)).toBeTruthy();
        expect(screen.queryByText(/满级紫阶神通 · 招意圆融/)).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /3极/ }));
        expect(screen.getByText(/满级紫阶神通 · 招意圆融/)).toBeTruthy();
    });
});

describe('SectModal theme detection (仙侠 vs 末日), pyramid member matching, and day-theme contrast', () => {
    const xianxiaSect: any = {
        ID: 'sect_xuanheng',
        名称: '玄衡仙宗',
        简介: '立足青州灵脉的修真宗门，下设清河镇外围据点（外门杂务兼清风分舵/清风门），表面恪守门规不涉世俗纷争，实则内里暗流涌动。',
        门规: ['尊师重道，不得残害同门', '严守宗门秘传，不得私自外传', '凡事须服从执法堂与长老裁决'],
        玩家职位: '杂役弟子',
        玩家贡献: 10,
        累计贡献: 10,
        门派资金: 3200,
        门派物资: 1800,
        建设度: 65,
        门派等级: '一流大派',
        门派规模: '小型门派',
        弟子总数: 98,
        堂口列表: [],
        藏经阁: [],
        兑换列表: [],
        商品列表: [],
        任务列表: [],
        重要成员: [
            { id: 'sect_member_player_1', 姓名: '杨培强', 性别: '男', 年龄: 27, 境界: '炼气一层', 身份: '杂役弟子', 简介: '玄衡仙宗当前门派成员，也是玩家本人。', 是否玩家本人: true },
            { id: 'm_yuehe', 姓名: '俞月荷', 性别: '女', 年龄: 26, 境界: '炼气一层', 身份: '外门弟子', 外貌: '容貌绝世清丽', 体态: '身形高挑匀称', 性格: '稳重可靠', 简介: '出身修真家族旁支的外门女修。' },
            { id: 'm_li', 姓名: '李执事', 性别: '男', 年龄: 42, 境界: '炼气八层', 身份: '执事', 简介: '执法堂执事。' },
            { id: 'm_qdn', 姓名: '齐大牛', 性别: '男', 年龄: 22, 境界: '未入境', 身份: '杂役弟子', 简介: '在山门外院挑水劈柴的杂役弟子。' },
            { id: 'm_hmx', 姓名: '何明轩', 性别: '男', 年龄: 24, 境界: '炼气六层', 身份: '内门弟子', 简介: '主峰剑阁内门弟子。' },
            { id: 'm_xqw', 姓名: '薛青梧', 性别: '女', 年龄: 25, 境界: '筑基初期', 身份: '真传弟子', 简介: '宗门重点栽培的真传女修。' },
            { id: 'm_zzs', 姓名: '周振山', 性别: '男', 年龄: 68, 境界: '金丹初期', 身份: '长老', 简介: '玄衡仙宗长老。' }
        ]
    };

    it('keeps 仙侠 sect on ancient sect labels even when description mentions 据点 and payload has 门派物资, and places all peers into PromotionPyramid tiers', () => {
        expect(识别组织题材风格(xianxiaSect, { 题材模式: '仙侠' } as any)).toBe('ancient');
        expect(识别组织题材风格(xianxiaSect, null)).toBe('ancient');
        expect(识别组织题材风格({ 名称: '曙光避难所', 简介: '末日丧尸围城后的幸存者营地' }, { 题材模式: '末日丧尸' } as any)).toBe('apocalypse');

        const { unmount } = render(
            <SectModal
                sectData={xianxiaSect}
                openingConfig={{ 题材模式: '仙侠' } as any}
                onClose={vi.fn()}
            />
        );

        // 不应被误判为营地 / 分工晋升 / 据点总览 / 物资库
        expect(screen.getByText('宗门大殿')).toBeTruthy();
        expect(screen.getByText('晋升之路')).toBeTruthy();
        expect(screen.getByText('聚宝阁')).toBeTruthy();
        expect(screen.getByText('藏经阁')).toBeTruthy();
        expect(screen.getByText('同门名录')).toBeTruthy();
        expect(screen.queryByText('营地成员')).toBeNull();
        expect(screen.queryByText('分工晋升')).toBeNull();
        expect(screen.queryByText('据点总览')).toBeNull();

        // 晋升之路中实际同门应各就各位（俞月荷/何明轩/薛青梧/李执事/周振山均出现）
        const pyramid = screen.getByRole('region', { name: '晋升之路' });
        expect(pyramid.textContent).toContain('杨培强');
        expect(pyramid.textContent).toContain('齐大牛');
        expect(pyramid.textContent).toContain('俞月荷');
        expect(pyramid.textContent).toContain('何明轩');
        expect(pyramid.textContent).toContain('薛青梧');
        expect(pyramid.textContent).toContain('李执事');
        expect(pyramid.textContent).toContain('周振山');

        // 切换到同门名录，长相/体态/性情在日间模式下必须带亮底深字类，避免黑底黑字
        fireEvent.click(screen.getByRole('button', { name: '同门名录' }));
        const appearanceChip = screen.getByText(/长相：容貌绝世清丽/);
        const bodyChip = screen.getByText(/体态：身形高挑匀称/);
        const traitChip = screen.getByText(/性情：稳重可靠/);
        expect(appearanceChip.className).toContain('[html[data-theme=day]_&]:text-stone-800');
        expect(appearanceChip.className).toContain('[html[data-theme=day]_&]:bg-stone-100');
        expect(bodyChip.className).toContain('[html[data-theme=day]_&]:text-stone-800');
        expect(traitChip.className).toContain('[html[data-theme=day]_&]:text-stone-800');
        unmount();

        // 手机端同步验证：不误判营地且长相/体态/性情可读性类完备
        render(
            <MobileSect
                sectData={xianxiaSect}
                openingConfig={{ 题材模式: '仙侠' } as any}
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('宗门')).toBeTruthy();
        expect(screen.getByText('晋升之路')).toBeTruthy();
        expect(screen.queryByText('营地成员')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '同门' }));
        expect(screen.getByText(/长相：容貌绝世清丽/).className).toContain('[html[data-theme=day]_&]:text-stone-800');
    });

    it('SocialModal uses 邀入门派 / 已入门派 for 仙侠 sect instead of 邀入营地 / 已在营地', () => {
        const social = 规范化社交列表([
            {
                id: 'npc_yuehe',
                姓名: '俞月荷',
                性别: '女',
                年龄: 26,
                是否主要角色: true,
                所属门派: '玄衡仙宗',
                简介: '玄衡仙宗外门弟子。'
            }
        ], { 合并同名: false });

        render(
            <SocialModal
                socialList={social as any}
                playerSect={xianxiaSect}
                openingConfig={{ 题材模式: '仙侠' } as any}
                onRecruitToSect={vi.fn()}
                onClose={vi.fn()}
            />
        );

        expect(screen.getByRole('button', { name: '已入门派' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /营地/ })).toBeNull();
    });

    it('SocialModal keeps ASD card visible when 亲密边界档案 is missing and renders compressed grid classes', () => {
        const companion = 构建初始伙伴NPC({
            初始伙伴: {
                enabled: true,
                姓名: '俞月荷',
                性别: '女',
                年龄: 18,
                性格: '青梅旧识，稳重体贴'
            }
        } as any);
        expect(companion?.亲密边界档案).toBeTruthy();

        const { container, unmount } = render(
            <SocialModal
                socialList={[{
                    id: 'npc_yuehe_status',
                    姓名: '俞月荷',
                    性别: '女',
                    年龄: 18,
                    是否主要角色: true,
                    当前位置: '城西驿道',
                    位置路径: '江南道 > 青石镇 > 城西驿道',
                    记忆: [{ 时间: '第一日', 内容: '结伴同行。' }]
                }] as any}
                nsfwEnabled
                onClose={vi.fn()}
            />
        );

        // 11 项属性一行容器、4 列随身状态容器、3 列底部信息容器
        expect(container.querySelector('.social-stats-grid')).toBeTruthy();
        expect(container.querySelector('.social-loadout-grid')).toBeTruthy();
        const bottomGrid = container.querySelector('.social-bottom-panels-grid') as HTMLElement | null;
        expect(bottomGrid).toBeTruthy();
        expect(bottomGrid?.style.getPropertyValue('--social-bottom-cols')).toBe('3');

        // 切换到香闺密档：NSFW 经历档案单行容器 & ASD 系统不消失
        fireEvent.click(screen.getByRole('tab', { name: '香闺密档' }));
        const nsfwGrid = container.querySelector('.social-nsfw-records-grid') as HTMLElement | null;
        expect(nsfwGrid).toBeTruthy();
        expect(nsfwGrid?.style.gridTemplateColumns).toBe('repeat(10, minmax(0, 1fr))');
        expect(screen.getByText('亲密边界档案')).toBeTruthy();
        expect(screen.getByText('ASD 反荡妇机制')).toBeTruthy();
        expect(screen.getByText('基线推演')).toBeTruthy();
        unmount();

        // 即使直接传 archive={null} 给 IntimacyBoundaryArchiveCard，仍显示基线推演 ASD 系统
        render(<IntimacyBoundaryArchiveCard archive={null} favorability={60} placePrivacy={90} />);
        expect(screen.getByText('基线推演')).toBeTruthy();
    });
});
