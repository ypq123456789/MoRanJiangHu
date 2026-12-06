// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';

afterEach(() => {
    cleanup();
});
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
    获取功法数值悬浮说明,
    构建功法法门参数视图,
    构建功法全层级路线图
} from '../utils/cultivationSystem';
import KungfuModal from '../components/features/Kungfu/KungfuModal';
import TopBar from '../components/layout/TopBar';
import { 构建地点树, 解析标准地点层级链 } from '../utils/locationTree';
import { getRoomPassages } from '../utils/roomConnections';
import { 检测移动目的地冲突 } from '../utils/travelConflict';
import { 创建开局门派状态 } from '../hooks/useGame/storyState';
import { 构建初始伙伴NPC } from '../utils/openingCompanion';
import { 渲染含档案引用文本 } from '../components/features/Chat/MessageRenderers';
import { 推断物品默认类型与描述, 规范化角色物品容器映射, 设置默认技艺运行时配置, 收口功法类型 } from '../hooks/useGame/stateTransforms';
import MobileKungfuModal from '../components/features/Kungfu/MobileKungfuModal';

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
        // 玩家手动卸空后 onUpdateCharacter 会设置 功法装配手动管理=true，规范化链据此保留全空意愿
        const keptEmpty = 规范化功法装配([innerArt, outerArt], emptied, { 禁止自动补装: true });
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

    it('正文中 <物品名> 尖括号引用在背包有对应物品时可渲染为点击按钮', () => {
        const onOpen = vi.fn();
        render(
            <div>
                {渲染含档案引用文本(
                    '先把这两瓶<清心散>和止血粉收好',
                    [{ ID: 'item_1', 名称: '清心散', 品质: '凡品', 类型: '丹药' }],
                    onOpen
                )}
            </div>
        );
        const btn = screen.getByRole('button', { name: /清心散/ });
        fireEvent.click(btn);
        expect(onOpen).toHaveBeenCalledWith('item_1');
    });

    it('正文中书名号地点与势力可悬浮展示简介并点击跳转', () => {
        const onOpenMap = vi.fn();
        const onOpenFaction = vi.fn();
        const mapNodes = [
            {
                ID: 'loc_heishui',
                名称: '黑水村',
                层级: '小地点',
                描述: '城北荒僻村落，外头常有散修出没。',
                控制势力: '青岚剑宗',
                归属: { 大地点: '东荒', 中地点: '苍梧郡', 小地点: '黑水村' }
            }
        ] as any[];
        const factions = [
            {
                ID: 'fac_qinglan',
                名称: '青岚剑宗',
                类型: '宗门',
                地盘归属: '苍梧郡',
                实力等级: 75,
                描述: '盘踞苍梧郡的剑道大宗，戒律森严。'
            }
        ] as any[];

        render(
            <div>
                {渲染含档案引用文本(
                    '《黑水村》外头叫《青岚剑宗》的戒律弟子封死了。',
                    [],
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    mapNodes,
                    onOpenMap,
                    factions,
                    onOpenFaction
                )}
            </div>
        );

        // 悬浮框只在 hover/focus 时挂载（portal 到 body），不再常驻 DOM
        fireEvent.mouseEnter(screen.getByRole('button', { name: /黑水村/ }));
        expect(screen.getByText('城北荒僻村落，外头常有散修出没。')).toBeTruthy();
        fireEvent.mouseEnter(screen.getByRole('button', { name: /青岚剑宗/ }));
        expect(screen.getByText('盘踞苍梧郡的剑道大宗，戒律森严。')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: /黑水村/ }));
        expect(onOpenMap).toHaveBeenCalledWith('loc_heishui');

        fireEvent.click(screen.getByRole('button', { name: /青岚剑宗/ }));
        expect(onOpenFaction).toHaveBeenCalledWith('fac_qinglan');
    });

    it('名词悬浮框通过 portal 挂在 body 下并用 fixed 定位，不再被正文容器的 overflow-hidden 裁切', () => {
        const mapNodes = [
            { ID: 'loc_qingyang', 名称: '青阳镇', 层级: '小地点', 描述: '雨夜里的青石板小镇。', 归属: { 大地点: '东荒', 中地点: '青州', 小地点: '青阳镇' } }
        ] as any[];
        const { container } = render(
            <div style={{ overflow: 'hidden', height: 20 }}>
                {渲染含档案引用文本('秋雨敲打着青阳镇西街的青瓦屋檐。', [], undefined, undefined, undefined, undefined, mapNodes, vi.fn())}
            </div>
        );
        const btn = screen.getByRole('button', { name: '青阳镇' });
        act(() => { fireEvent.mouseEnter(btn); });
        const tooltip = document.querySelector('[data-entity-tooltip="location"]') as HTMLElement | null;
        expect(tooltip).toBeTruthy();
        // 挂在 body 下而不是正文容器里，所以祖先的 overflow-hidden 裁不到它
        expect(tooltip!.parentElement).toBe(document.body);
        expect(container.contains(tooltip)).toBe(false);
        expect(tooltip!.className).toContain('fixed');
        expect(tooltip!.className).not.toContain('absolute');
        expect(tooltip!.style.visibility).toBe('visible');
        expect(tooltip!.textContent).toContain('青阳镇');
        expect(tooltip!.textContent).toContain('雨夜里的青石板小镇。');
        // jsdom 里 getBoundingClientRect 全是 0，上方空间不足 → 自动翻到下方（top 为 gap），而不是被裁掉
        expect(tooltip!.style.top).toBe('8px');
        act(() => { fireEvent.mouseLeave(btn); });
        expect(document.querySelector('[data-entity-tooltip="location"]')).toBeNull();
    });

    it('正文纯文本已知地点与势力兜底可悬浮并点击跳转，且按最长名称优先匹配', () => {
        const onOpenMap = vi.fn();
        const onOpenFaction = vi.fn();
        const mapNodes = [
            { ID: 'loc_qingxi', 名称: '青溪', 层级: '中地点', 描述: '苍梧外围水系。', 归属: { 大地点: '东荒', 中地点: '青溪', 小地点: '' } },
            { ID: 'loc_qingxizhen', 名称: '青溪镇', 层级: '小地点', 描述: '边陲小集镇，坊市热闹。', 归属: { 大地点: '东荒', 中地点: '青溪', 小地点: '青溪镇' } }
        ] as any[];
        const factions = [
            { ID: 'fac_xuezhangfang', 名称: '血账房', 类型: '暗庄', 地盘归属: '青溪镇', 实力等级: 40, 描述: '专营高利灵石死债的地下账房。' }
        ] as any[];

        render(
            <div>
                {渲染含档案引用文本(
                    '青溪镇东口刚被封住，血账房的人又在门口晃了一圈。',
                    [],
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    mapNodes,
                    onOpenMap,
                    factions,
                    onOpenFaction
                )}
            </div>
        );

        const townBtn = screen.getByRole('button', { name: '青溪镇' });
        expect(screen.queryByRole('button', { name: '青溪' })).toBeNull();
        fireEvent.mouseEnter(townBtn);
        expect(screen.getByText('边陲小集镇，坊市热闹。')).toBeTruthy();
        fireEvent.mouseLeave(townBtn);
        fireEvent.click(townBtn);
        expect(onOpenMap).toHaveBeenCalledWith('loc_qingxizhen');

        const factionBtn = screen.getByRole('button', { name: '血账房' });
        fireEvent.mouseEnter(factionBtn);
        expect(screen.getByText('专营高利灵石死债的地下账房。')).toBeTruthy();
        fireEvent.mouseLeave(factionBtn);
        fireEvent.click(factionBtn);
        expect(onOpenFaction).toHaveBeenCalledWith('fac_xuezhangfang');
    });

    it('不同支系存在同名地点时，正文里的地点引用不再按名称跳转（避免跳到错误支系）', () => {
        const onOpenMap = vi.fn();
        // 两座建筑里各有一间「正堂」：按名称取第一个会跳到错的建筑
        const sameNameRooms = [
            { ID: 'loc_yangjia', 名称: '杨家旧屋', 层级: '区地点', 描述: '杨家的老宅。' },
            { ID: 'loc_yang_hall', 名称: '正堂', 层级: '子地点', 父级ID: 'loc_yangjia', 描述: '杨家旧屋的正堂。' },
            { ID: 'loc_chenjia', 名称: '陈家老宅', 层级: '区地点', 描述: '陈家的祖屋。' },
            { ID: 'loc_chen_hall', 名称: '正堂', 层级: '子地点', 父级ID: 'loc_chenjia', 描述: '陈家老宅的正堂。' }
        ] as any[];
        render(
            <div>
                {渲染含档案引用文本('你走进了正堂。', [], undefined, undefined, undefined, undefined, sameNameRooms, onOpenMap)}
            </div>
        );
        expect(screen.queryByRole('button', { name: '正堂' })).toBeNull();
        // 名称唯一的地点仍可跳转
        render(
            <div>
                {渲染含档案引用文本('你走到了杨家旧屋。', [], undefined, undefined, undefined, undefined, sameNameRooms, onOpenMap)}
            </div>
        );
        fireEvent.click(screen.getByRole('button', { name: '杨家旧屋' }));
        expect(onOpenMap).toHaveBeenCalledWith('loc_yangjia');
    });

    it('歧义长名被整词吞掉后不回退成较短唯一名的链接，独立出现的短名仍可跳转', () => {
        const onOpenMap = vi.fn();
        // 「青溪」唯一；「青溪镇」有两处（分属不同支系）。正文写「青溪镇」时不能被「青溪」抢走并跳错。
        const nodes = [
            { ID: 'loc_qingxi', 名称: '青溪', 层级: '小地点', 描述: '一条穿城的溪。' },
            { ID: 'loc_zhen_a', 名称: '青溪镇', 层级: '区地点', 父级ID: 'loc_qingxi', 描述: '东岸的镇子。' },
            { ID: 'loc_zhen_b', 名称: '青溪镇', 层级: '区地点', 父级ID: 'loc_qingxi', 描述: '西岸的镇子。' }
        ] as any[];
        const { container } = render(
            <div>{渲染含档案引用文本('你到了青溪镇，天色已晚。', [], undefined, undefined, undefined, undefined, nodes, onOpenMap)}</div>
        );
        expect(container.textContent).toBe('你到了青溪镇，天色已晚。');
        expect(screen.queryByRole('button', { name: '青溪' })).toBeNull();
        expect(screen.queryByRole('button', { name: '青溪镇' })).toBeNull();
        // 独立出现的无歧义短名仍正常链接
        render(
            <div>{渲染含档案引用文本('你沿着青溪走了很久。', [], undefined, undefined, undefined, undefined, nodes, onOpenMap)}</div>
        );
        fireEvent.click(screen.getByRole('button', { name: '青溪' }));
        expect(onOpenMap).toHaveBeenCalledWith('loc_qingxi');
    });

    it('两个势力记录同名时，正文里的势力名不再按名称跳转（避免跳到错误势力）', () => {
        const onOpenFaction = vi.fn();
        const sameNameFactions = [
            { ID: 'fac_a', 名称: '青云盟', 类型: '帮派', 地盘归属: '东郡', 实力等级: 30, 描述: '东郡的青云盟分舵。' },
            { ID: 'fac_b', 名称: '青云盟', 类型: '帮派', 地盘归属: '西郡', 实力等级: 50, 描述: '西郡的青云盟总舵。' }
        ] as any[];
        render(
            <div>
                {渲染含档案引用文本('青云盟的人又来了。', [], undefined, undefined, undefined, undefined, undefined, undefined, sameNameFactions, onOpenFaction)}
            </div>
        );
        expect(screen.queryByRole('button', { name: '青云盟' })).toBeNull();
    });

    it('势力同名的长名也不会回退成较短唯一势力的链接', () => {
        const onOpenFaction = vi.fn();
        const factions = [
            { ID: 'fac_qingyun', 名称: '青云', 类型: '宗门', 描述: '宗门本体。' },
            { ID: 'fac_zhi_a', 名称: '青云盟', 类型: '帮派', 描述: '东郡分舵。' },
            { ID: 'fac_zhi_b', 名称: '青云盟', 类型: '帮派', 描述: '西郡分舵。' }
        ] as any[];
        const { container } = render(
            <div>{渲染含档案引用文本('青云盟的人又来了。', [], undefined, undefined, undefined, undefined, undefined, undefined, factions, onOpenFaction)}</div>
        );
        expect(container.textContent).toBe('青云盟的人又来了。');
        expect(screen.queryByRole('button', { name: '青云' })).toBeNull();
    });

    it('《X》没解析到实体时整段按原文输出，不再把 X 的子串链到别的实体', () => {
        const onOpenMap = vi.fn();
        // 地图只有「青溪」；正文显式写了《青溪镇》，不能变成一个指向「青溪」的按钮
        const nodes = [{ ID: 'loc_qingxi', 名称: '青溪', 层级: '小地点', 描述: '一条穿城的溪。' }] as any[];
        const { container } = render(
            <div>{渲染含档案引用文本('你到了《青溪镇》歇脚。', [], undefined, undefined, undefined, undefined, nodes, onOpenMap)}</div>
        );
        expect(container.textContent).toBe('你到了《青溪镇》歇脚。');
        expect(screen.queryByRole('button', { name: /青溪/ })).toBeNull();
        // 同一段里独立出现的「青溪」仍然正常链接
        render(
            <div>{渲染含档案引用文本('过了《青溪镇》，你沿青溪走。', [], undefined, undefined, undefined, undefined, nodes, onOpenMap)}</div>
        );
        expect(screen.getAllByRole('button', { name: '青溪' })).toHaveLength(1);
    });

    it('地点与势力跨类型同名时，《名称》不生成链接，而不是永远打开舆图', () => {
        const onOpenMap = vi.fn();
        const onOpenFaction = vi.fn();
        // 宗门「青云剑宗」同时也是它的驻地节点名
        const nodes = [{ ID: 'DT-001', 名称: '青云剑宗', 层级: '区地点', 描述: '宗门驻地。' }] as any[];
        const factions = [{ ID: 'fac_qingyun', 名称: '青云剑宗', 类型: '宗门', 描述: '宗门本体。' }] as any[];
        const { container } = render(
            <div>{渲染含档案引用文本('《青云剑宗》的弟子来了。', [], undefined, undefined, undefined, undefined, nodes, onOpenMap, factions, onOpenFaction)}</div>
        );
        expect(container.textContent).toBe('《青云剑宗》的弟子来了。');
        expect(screen.queryByRole('button', { name: /青云剑宗/ })).toBeNull();
        // 不写《》的纯文本同理：不能因为地点先入表就把势力提及变成地点按钮
        const plain = render(
            <div>{渲染含档案引用文本('青云剑宗的弟子来了。', [], undefined, undefined, undefined, undefined, nodes, onOpenMap, factions, onOpenFaction)}</div>
        );
        expect(plain.container.textContent).toBe('青云剑宗的弟子来了。');
        expect(screen.queryByRole('button', { name: /青云剑宗/ })).toBeNull();
    });

    it('来源、境界、消耗类型都没给线索的功法：默认境界表跟随当前题材（仙侠→炼气期，武侠→三流境界）', () => {
        const bareArt = { ID: 'kf_bare', 名称: '基础吐纳功', 类型: '内功', 品质: '凡品' };
        设置默认技艺运行时配置('仙侠');
        try {
            const xianxia = 规范化角色物品容器映射({ 功法列表: [{ ...bareArt }] } as any, {} as any) as any;
            expect(xianxia.功法列表[0].境界限制).toBe('炼气期');
        } finally {
            设置默认技艺运行时配置('武侠');
        }
        const wuxia = 规范化角色物品容器映射({ 功法列表: [{ ...bareArt }] } as any, {} as any) as any;
        expect(wuxia.功法列表[0].境界限制).toBe('三流境界');
        // 显式给出的有效境界限制不被题材默认值覆盖
        const explicit = 规范化角色物品容器映射({ 功法列表: [{ ...bareArt, 境界限制: '金丹期' }] } as any, {} as any) as any;
        expect(explicit.功法列表[0].境界限制).toBe('金丹期');
    });

    it('功法面板与存档规范化同一口径：题材专属能力类型（魔法 / 医疗）原样保留，不被武学纠正改成外功', () => {
        // 西幻存档里的「魔法」
        设置默认技艺运行时配置('西方奇幻');
        try {
            expect(收口功法类型('火球术', '魔法')).toBe('魔法');
            const stored = 规范化角色物品容器映射({ 功法列表: [{ ID: 'kf_fire', 名称: '火球术', 类型: '魔法', 品质: '凡品' }] } as any, {} as any) as any;
            expect(stored.功法列表[0].类型).toBe('魔法');
            // 桌面与手机面板渲染时也必须保留类别：筛选标签与「能力类别 · 魔法」不能变成「外功」
            //（槽位名仍是武学口径的「外功招式」槽：攻击型题材能力沿用该槽位装配，不在本次改动范围）
            const { container, unmount } = render(
                <KungfuModal skills={stored.功法列表} character={{ 姓名: '法师', 功法列表: stored.功法列表, 功法装配: { 主修心法: null, 辅修心法: [], 外功招式: [], 身法遁法: null } } as any} topicMode="西方奇幻" onClose={() => {}} />
            );
            expect(container.textContent).toContain('能力类别 · 魔法');
            expect(screen.getAllByText('魔法').length).toBeGreaterThanOrEqual(1);
            expect(container.textContent).not.toMatch(/能力类别 · 外功/);
            unmount();
            const mobile = render(
                <MobileKungfuModal skills={stored.功法列表} character={{ 姓名: '法师', 功法列表: stored.功法列表, 功法装配: { 主修心法: null, 辅修心法: [], 外功招式: [], 身法遁法: null } } as any} topicMode="西方奇幻" onClose={() => {}} />
            );
            expect(mobile.container.textContent).toContain('魔法');
            expect(mobile.container.textContent).not.toMatch(/能力类别 · 外功/);
        } finally {
            设置默认技艺运行时配置('武侠');
        }
        // 武侠题材下「魔法」不在列表里，仍按武学规则纠正
        expect(收口功法类型('火球术', '魔法')).toBe('外功');
        expect(收口功法类型('基础吐纳功', '')).toBe('内功');
    });

    it('回放诊断包真实对话与存档物品：尖括号物品、纯文本地点与势力均可悬浮点击，且清洗剧情获取/剧情物品', () => {
        const onOpenInventory = vi.fn();
        const onOpenMap = vi.fn();
        const onOpenFaction = vi.fn();

        const rawDiagItems = [
            { ID: 'itm_auto_2', 名称: '清心散', 类型: '剧情物品', 数量: 2, 堆叠数量: 2, 描述: '剧情获取' },
            { ID: 'itm_auto_3', 名称: '下品灵石', 类型: '剧情物品', 数量: 8, 堆叠数量: 8, 描述: '剧情获取' },
            { ID: 'itm_auto_4', 名称: '凡俗铜钱', 类型: '剧情物品', 数量: 300, 堆叠数量: 300, 描述: '剧情获取' }
        ];
        const sanitizedItems = rawDiagItems.map((it) => ({
            ...it,
            ...推断物品默认类型与描述(it.名称, it.类型, it.描述)
        }));

        expect(sanitizedItems[0].类型).toBe('消耗品');
        expect(sanitizedItems[0].描述).not.toBe('剧情获取');
        expect(sanitizedItems[1].类型).toBe('杂物');
        expect(sanitizedItems[1].描述).toContain('灵石');
        expect(sanitizedItems[2].类型).toBe('杂物');
        expect(sanitizedItems[2].描述).toContain('钱币');

        // 旧档把兵器 / 衣甲 / 佩饰标成「剧情物品」时，必须落到背包与详情面板认识的具体类别，而不是泛化的「装备」
        expect(推断物品默认类型与描述('青钢剑', '剧情物品').类型).toBe('武器');
        expect(推断物品默认类型与描述('玄铁重甲', '剧情物品').类型).toBe('防具');
        expect(推断物品默认类型与描述('白玉佩', '剧情物品').类型).toBe('饰品');
        expect(推断物品默认类型与描述('青钢剑', '装备').类型).toBe('装备');
        // 明确的类别词优先于单字药名词根：「炼丹秘籍」是秘籍，不是丹药；缺描述时也不能补出药散描述（否则会被补上回血效果）
        const alchemyTome = 推断物品默认类型与描述('炼丹秘籍', '', '');
        expect(alchemyTome.类型).toBe('秘籍');
        expect(alchemyTome.描述).not.toMatch(/药散|疗伤|回血/);
        expect(推断物品默认类型与描述('清心散', '', '').类型).toBe('消耗品');
        expect(推断物品默认类型与描述('清心散', '', '').描述).toContain('药散');
        // 显式类型仍然优先于名称推断
        expect(推断物品默认类型与描述('炼丹秘籍', '消耗品', '').类型).toBe('消耗品');
        // 规范化物品列表时类型缺失的物品也必须按名称推断，不能先被填成「杂物」堵死推断
        const nameOnly = 规范化角色物品容器映射({ 物品列表: [{ 名称: '铁剑' }, { 名称: '疗伤药' }, { 名称: '青玉' }] } as any, {} as any);
        const nameOnlyItems = (nameOnly as any).物品列表 || [];
        expect(nameOnlyItems.map((it: any) => it.类型)).toEqual(['武器', '消耗品', '杂物']);

        const mapNodes = [
            { ID: 'loc_powaxiang', 名称: '破瓦巷', 层级: '区地点', 描述: '青溪镇西隅的旧巷，多为贫苦散修聚居。' },
            { ID: 'loc_qingxizhen', 名称: '青溪镇', 层级: '小地点', 描述: '苍梧郡边陲小集镇，坊市往来颇繁。' },
            { ID: 'loc_heishui', 名称: '黑水村', 层级: '小地点', 描述: '青溪镇北一炷香外的荒村。' }
        ] as any[];
        const factions = [
            { ID: 'fac_qinglan', 名称: '青岚剑宗', 类型: '宗门', 地盘归属: '苍梧郡', 实力等级: 78, 描述: '苍梧郡剑道大宗，戒律堂素来严苛。' },
            { ID: 'fac_xuezhangfang', 名称: '血账房', 类型: '暗庄', 地盘归属: '青溪镇', 实力等级: 42, 描述: '专放死债的高利暗庄，认钱不认人。' }
        ] as any[];

        const realLogs = [
            '“先把这两瓶<清心散>和止血粉收好，外头那几味活血散瘀的草药我也给你按分量包好了，明天不管遇到什么茬子，身上备着药总比两眼一抹黑强。”',
            '“青溪镇东口和坊市主街交界的地方，这会儿已经叫青岚剑宗的戒律弟子拿铁木栅栏封死了……三天前黑水村外头有一名剑宗执事丢了踪影。”',
            '“破瓦巷离黑水村往北走也就一炷香的脚程……更麻烦的是，血账房那边可不会因为剑宗封了镇就宽限日子。”'
        ];

        render(
            <div>
                {realLogs.map((line, i) => (
                    <p key={i}>
                        {渲染含档案引用文本(
                            line,
                            sanitizedItems,
                            onOpenInventory,
                            undefined,
                            undefined,
                            undefined,
                            mapNodes,
                            onOpenMap,
                            factions,
                            onOpenFaction
                        )}
                    </p>
                ))}
            </div>
        );

        fireEvent.click(screen.getByRole('button', { name: /清心散/ }));
        expect(onOpenInventory).toHaveBeenCalledWith('itm_auto_2');

        fireEvent.click(screen.getByRole('button', { name: '青溪镇' }));
        expect(onOpenMap).toHaveBeenCalledWith('loc_qingxizhen');

        fireEvent.click(screen.getAllByRole('button', { name: '黑水村' })[0]);
        expect(onOpenMap).toHaveBeenCalledWith('loc_heishui');

        fireEvent.click(screen.getByRole('button', { name: '破瓦巷' }));
        expect(onOpenMap).toHaveBeenCalledWith('loc_powaxiang');

        fireEvent.click(screen.getByRole('button', { name: '青岚剑宗' }));
        expect(onOpenFaction).toHaveBeenCalledWith('fac_qinglan');

        fireEvent.click(screen.getByRole('button', { name: '血账房' }));
        expect(onOpenFaction).toHaveBeenCalledWith('fac_xuezhangfang');
    });

    it('功法系统重构：腿法纠偏为外功槽、传承与境界口径统一、心法/外功/身法差异化参数与最终结果、分段经验条含紫阶满级增益且移除冗余模块', () => {
        const legArt: any = {
            ID: 'leg_1',
            名称: '青崖入门腿法',
            类型: '被动', // 旧档误标为道基被动
            品质: '凡品',
            来源: '青崖真宫藏经阁',
            境界限制: '杂役弟子', // 旧档误填门派职位
            当前重数: 1,
            最高重数: 10,
            当前熟练度: 20,
            升级经验: 100,
            基础伤害: 8,
            加成属性: '力量',
            加成系数: 0.5,
            内力系数: 0.2,
            消耗类型: '灵力',
            消耗数值: 6
        };
        const breathArt: any = {
            ID: 'breath_1',
            名称: '青崖引气诀',
            类型: '法诀',
            品质: '凡品',
            来源: '青崖真宫入门传承',
            境界限制: '炼气期',
            当前重数: 2,
            最高重数: 10,
            当前熟练度: 35,
            升级经验: 120,
            消耗类型: '灵力'
        };
        const moveArt: any = {
            ID: 'move_1',
            名称: '青崖流云步',
            类型: '遁法',
            品质: '良品',
            来源: '青崖真宫藏经阁',
            境界限制: '外门弟子',
            当前重数: 1,
            最高重数: 8,
            当前熟练度: 0,
            升级经验: 100,
            消耗类型: '灵力'
        };

        // 1. 旧档错装在辅修心法槽的腿法会自动迁移至外功招式槽
        const normalizedSlots = 规范化功法装配([legArt, breathArt, moveArt], {
            主修心法: 'breath_1',
            辅修心法: ['leg_1'],
            外功招式: [],
            身法遁法: null
        });
        expect(normalizedSlots.主修心法).toBe('breath_1');
        expect(normalizedSlots.辅修心法).toEqual([]);
        expect(normalizedSlots.外功招式).toContain('leg_1');

        // 2. 三类功法的法门参数完全差异化且各自给出最终折算结果
        const role: any = { 姓名: '杨培强', 力量: 6, 敏捷: 8, 体质: 5, 根骨: 7, 悟性: 6, 境界层级: 3, 功法装配: normalizedSlots };
        const innerView = 构建功法法门参数视图(breathArt, role, '主修心法');
        const attackView = 构建功法法门参数视图(legArt, role, '外功招式');
        const moveView = 构建功法法门参数视图(moveArt, role, '身法遁法');

        expect(innerView.cards.map((c) => c.label)).toEqual(['气海扩容', '根骨养脉', '周天吐纳']);
        expect(innerView.finalResultBadges.join(' ')).toContain('灵力上限');
        expect(attackView.cards[0].label).toBe('招式基础威力');
        expect(attackView.finalResultBadges.join(' ')).toContain('单招总威力');
        expect(attackView.finalResultBadges.join(' ')).toContain('面板攻击 +');
        expect(moveView.cards[0].label).toBe('步法提速');
        expect(moveView.finalResultBadges.join(' ')).toContain('面板身法 +');

        // 3. 分段路线图经验递增、宽度递增、最后一层拥有紫阶神通增益
        const roadmap = 构建功法全层级路线图(breathArt, '主修心法');
        expect(roadmap).toHaveLength(10);
        expect(roadmap[9].expRequired).toBeGreaterThan(roadmap[0].expRequired);
        expect(roadmap[9].widthPercent).toBeGreaterThan(roadmap[0].widthPercent);
        expect(roadmap[9].isMaxStage).toBe(true);
        expect(roadmap[9].purpleSpecialTitle).toContain('满级紫阶神通');

        // 4. 界面渲染验证：传承统一为「青崖真宫传承」、境界要求统一为「炼气期」、移除大成感悟/法门圆满
        render(
            <KungfuModal
                skills={[legArt, breathArt, moveArt]}
                character={role}
                topicMode="仙侠"
                onClose={() => {}}
            />
        );

        // 当前默认选中《青崖入门腿法》：传承名与境界要求均已规整
        expect(screen.getByText('青崖真宫传承')).toBeTruthy();
        expect(screen.getByText('炼气期')).toBeTruthy();
        expect(screen.queryByText('杂役弟子')).toBeNull();
        expect(screen.getAllByText(/单招总威力/).length).toBeGreaterThanOrEqual(1);
        // 非满级层默认不常驻展示满级紫阶神通预览，悬停或点击最末满级层后再展示
        expect(screen.queryByText(/满级紫阶神通 · 招意圆融/)).toBeNull();
        const maxStageButtons = screen.getAllByRole('button', { name: /·极/ });
        expect(maxStageButtons.length).toBeGreaterThanOrEqual(1);
        fireEvent.click(maxStageButtons[0]);
        expect(screen.getByText(/满级紫阶神通 · 招意圆融/)).toBeTruthy();

        // 已删除旧版冗余模块
        expect(screen.queryByText('大成感悟')).toBeNull();
        expect(screen.queryByText('法门圆满')).toBeNull();
        expect(screen.queryByText('层层精进：层级总纲')).toBeNull();
        expect(screen.queryByText('神通显化：境界特效')).toBeNull();

        // 功法界面不再出现无意义的「道基被动」类别，右上角筛选与标签统一为规范类别
        expect(screen.queryByText(/道基被动/)).toBeNull();
        expect(screen.getAllByText(/内功心法/).length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText(/外功武技/).length).toBeGreaterThanOrEqual(1);

        // 切换到《青崖引气诀》：传承名依然统一为「青崖真宫传承」，且显示心法专属参数而非基础伤害
        fireEvent.click(screen.getByText('青崖引气诀'));
        expect(screen.getByText('青崖真宫传承')).toBeTruthy();
        expect(screen.getByText('气海扩容')).toBeTruthy();
        expect(screen.queryByText('基础伤害')).toBeNull();
        expect(screen.queryByText(/满级紫阶神通 · 气海归元/)).toBeNull();
        const breathMaxButtons = screen.getAllByRole('button', { name: /·极/ });
        expect(breathMaxButtons.length).toBeGreaterThanOrEqual(1);
        fireEvent.click(breathMaxButtons[0]);
        expect(screen.getByText(/满级紫阶神通 · 气海归元/)).toBeTruthy();
    });

    it('回放诊断包真实错位环境与房间：消除带场所前缀的孤立假房间以恢复通路，且顶栏展示真实六层路径并支持点击跳转舆图', () => {
        const world: any = {
            地图层级: [
                { ID: 'r1', 名称: '太初灵界', 层级: '寰宇', 父级ID: '' },
                { ID: 'c1', 名称: '东离州陆', 层级: '大地点', 父级ID: 'r1' },
                { ID: 'p1', 名称: '青岚郡', 层级: '中地点', 父级ID: 'c1' },
                { ID: 't1', 名称: '青溪镇', 层级: '小地点', 父级ID: 'p1' },
                { ID: 'v1', 名称: '破瓦巷', 层级: '区地点', 父级ID: 't1' },
                { ID: 'rm_hall', 名称: '杨家旧屋正堂', 层级: '子地点', 父级ID: 'v1', 描述: '木窗糊麻纸的旧屋堂屋。', 连通房间: ['地下暗窖'] },
                { ID: 'rm_cellar', 名称: '地下暗窖', 层级: '子地点', 父级ID: 'v1', 描述: '青砖下的隐蔽暗窖。' },
                // 模拟旧档因粘连前缀误生成的无描述无通路孤立节点
                { ID: 'room:["v1","破瓦巷杨家旧屋正堂"]', 名称: '破瓦巷杨家旧屋正堂', 层级: '子地点', 父级ID: 'v1', 描述: '' }
            ]
        };
        const messyEnv: any = {
            时间: '1:01:01:00:30',
            大地点: '东离州陆/青岚郡/青溪镇',
            中地点: '破瓦巷',
            小地点: '青溪镇',
            具体地点: '破瓦巷杨家旧屋正堂',
            天气: { 天气: '阴', 结束日期: '1:01:01:06:00' },
            环境变量: []
        };

        const tree = 构建地点树(world, messyEnv);
        // 1. 当前节点精准落回真房间「杨家旧屋正堂」，孤立假房间已被合并消除，且真房间拥有通往「地下暗窖」的通路
        expect(tree.当前节点?.ID).toBe('rm_hall');
        expect(tree.当前节点?.名称).toBe('杨家旧屋正堂');
        expect(tree.当前节点?.描述).toContain('木窗糊麻纸');
        const venue = tree.节点映射.get('v1')!;
        expect(venue.子节点.map((c) => c.名称)).toEqual(['杨家旧屋正堂', '地下暗窖']);
        const passages = getRoomPassages(venue.子节点);
        expect(passages).toHaveLength(1);
        expect(passages[0].map((r) => r.名称)).toEqual(['杨家旧屋正堂', '地下暗窖']);

        // 2. 标准六层路径与地图完全一致，不再出现斜杠粘连和重复的「青溪镇」
        const chain = 解析标准地点层级链(world, messyEnv);
        expect(chain.map((c) => c.name)).toEqual([
            '太初灵界',
            '东离州陆',
            '青岚郡',
            '青溪镇',
            '破瓦巷',
            '杨家旧屋正堂'
        ]);

        // 3. 顶部栏渲染完整六层路径，点击任意一级地名直接触发跳转舆图对应节点
        const onOpenMapLocation = vi.fn();
        render(
            <TopBar
                环境={messyEnv}
                world={world}
                timeFormat="传统"
                onOpenMapLocation={onOpenMapLocation}
            />
        );

        const townSeg = screen.getByText('青溪镇');
        fireEvent.click(townSeg);
        expect(onOpenMapLocation).toHaveBeenCalledWith('t1');

        const currentRoomSeg = screen.getByText('杨家旧屋正堂');
        fireEvent.click(currentRoomSeg);
        expect(onOpenMapLocation).toHaveBeenCalledWith('rm_hall');
    });

    it('地图树定位不到当前位置时（刚进入未收录的新场景），顶栏回退到环境地点而不是地图根节点', () => {
        const world = {
            地图层级: [
                { ID: 'r1', 名称: '太初灵界', 层级: '寰宇', 父级ID: '' },
                { ID: 'c1', 名称: '东离州陆', 层级: '大地点', 父级ID: 'r1' },
                { ID: 't1', 名称: '青溪镇', 层级: '小地点', 父级ID: 'c1' }
            ]
        } as any;
        // 玩家已经走进一个地图尚未收录的新地点
        const envAtUnchartedPlace = {
            大地点: '东离州陆', 中地点: '黑风岭', 小地点: '无名山洞', 具体地点: '洞口'
        } as any;

        const chain = 解析标准地点层级链(world, envAtUnchartedPlace);
        // 不能只显示地图根「太初灵界」，那等于告诉玩家「你在整个世界」
        expect(chain.map((c) => c.name)).toEqual(['东离州陆', '黑风岭', '无名山洞', '洞口']);

        // 地图能定位时仍然 100% 采用地图树的真实六层路径
        const envOnMap = { 大地点: '太初灵界', 中地点: '东离州陆', 小地点: '青溪镇' } as any;
        expect(解析标准地点层级链(world, envOnMap).map((c) => c.name)).toEqual(['太初灵界', '东离州陆', '青溪镇']);

        // 最深字段是复合路径、地图只收录了前缀时（具体地点「青溪镇/未收录房间」），不能算定位成功
        const envCompositeTailMissing = { 大地点: '东离州陆', 中地点: '青溪镇', 小地点: '青溪镇', 具体地点: '青溪镇/未收录房间' } as any;
        const compositeChain = 解析标准地点层级链(world, envCompositeTailMissing).map((c) => c.name);
        expect(compositeChain).toContain('未收录房间');
        expect(compositeChain).not.toEqual(['太初灵界', '东离州陆', '青溪镇']);

        // 上级地点在地图里缺失时，更深层地点即使全局唯一同名，也不能跳到地图的另一条支系
        const twoBranches = {
            地图层级: [
                { ID: 'r1', 名称: '太初灵界', 层级: '寰宇', 父级ID: '' },
                { ID: 'c1', 名称: '东离州陆', 层级: '大地点', 父级ID: 'r1' },
                { ID: 't1', 名称: '青溪镇', 层级: '小地点', 父级ID: 'c1' },
                { ID: 'c2', 名称: '西漠州陆', 层级: '大地点', 父级ID: 'r1' },
                { ID: 't2', 名称: '黑石城', 层级: '小地点', 父级ID: 'c2' }
            ]
        } as any;
        const envBrokenAncestor = { 大地点: '东离州陆', 中地点: '不存在的郡', 小地点: '黑石城' } as any;
        const brokenChain = 解析标准地点层级链(twoBranches, envBrokenAncestor).map((c) => c.name);
        expect(brokenChain).toEqual(['东离州陆', '不存在的郡', '黑石城']);

        // 同一祖先链里上下两级同名（小地点「听雨楼」里有房间「听雨楼」）：按环境字段对应的层级收窄，不判成歧义
        const sameNameNested = {
            地图层级: [
                { ID: 'r1', 名称: '太初灵界', 层级: '寰宇', 父级ID: '' },
                { ID: 'c1', 名称: '东离州陆', 层级: '大地点', 父级ID: 'r1' },
                { ID: 'b1', 名称: '听雨楼', 层级: '小地点', 父级ID: 'c1' },
                { ID: 'b1_hall', 名称: '听雨楼', 层级: '区地点', 父级ID: 'b1' }
            ]
        } as any;
        const nestedChain = 解析标准地点层级链(sameNameNested, { 大地点: '太初灵界', 中地点: '东离州陆', 小地点: '听雨楼', 具体地点: '听雨楼' } as any);
        expect(nestedChain.map((c) => c.id)).toEqual(['r1', 'c1', 'b1', 'b1_hall']);

        // 收窄不能误伤真正的歧义：两座不同建筑里各有一间「正堂」，层级相同无法收窄，不能随便挑一间
        const twoHalls = {
            地图层级: [
                { ID: 'r1', 名称: '太初灵界', 层级: '寰宇', 父级ID: '' },
                { ID: 'c1', 名称: '东离州陆', 层级: '大地点', 父级ID: 'r1' },
                { ID: 'v1', 名称: '杨家旧屋', 层级: '区地点', 父级ID: 'c1' },
                { ID: 'v2', 名称: '陈家老宅', 层级: '区地点', 父级ID: 'c1' },
                { ID: 'h_a', 名称: '正堂', 层级: '子地点', 父级ID: 'v1' },
                { ID: 'h_b', 名称: '正堂', 层级: '子地点', 父级ID: 'v2' }
            ]
        } as any;
        const hallChain = 解析标准地点层级链(twoHalls, { 大地点: '太初灵界', 中地点: '东离州陆', 具体地点: '正堂' } as any);
        expect(hallChain.map((c) => c.id)).not.toContain('h_a');
        expect(hallChain.map((c) => c.id)).not.toContain('h_b');
    });

    it('具体地点没有分隔符时，用地图节点名把粘连串拆成六层并带节点 ID', () => {
        // 诊断单实际数据：具体地点='破瓦巷青石小院东厢旧室'，中间没有 '/' 或 '>'。
        // 旧实现只把它当一整段，顶栏只能显示 4 层且末段对不上任何地图节点。
        const world = {
            地图层级: [
                { ID: 'r1', 名称: '沧溟南域', 层级: '大地点', 父级ID: '' },
                { ID: 'm1', 名称: '苍梧山脉', 层级: '中地点', 父级ID: 'r1' },
                { ID: 't1', 名称: '青溪镇', 层级: '小地点', 父级ID: 'm1' },
                { ID: 'l1', 名称: '破瓦巷', 层级: '区地点', 父级ID: 't1' },
                { ID: 'y1', 名称: '青石小院', 层级: '子地点', 父级ID: 'l1' },
                { ID: 'room1', 名称: '东厢旧室', 层级: '子地点', 父级ID: 'y1' }
            ]
        } as any;
        const env = {
            大地点: '沧溟南域', 中地点: '苍梧山脉', 小地点: '青溪镇', 具体地点: '破瓦巷青石小院东厢旧室'
        } as any;

        const chain = 解析标准地点层级链(world, env);
        expect(chain.map((c) => c.name)).toEqual(['沧溟南域', '苍梧山脉', '青溪镇', '破瓦巷', '青石小院', '东厢旧室']);
        expect(chain.map((c) => c.layer)).toEqual(['大地点', '中地点', '小地点', '区地点', '子地点', '子地点']);
        expect(chain.map((c) => c.id)).toEqual(['r1', 'm1', 't1', 'l1', 'y1', 'room1']);

        // 地图树本身也要定位到房间：否则舆图高亮仍停在小地点，顶栏与地图不同步
        const tree = 构建地点树(world, env);
        expect(tree.当前位置已在地图定位).toBe(true);
        expect(tree.当前节点?.名称).toBe('东厢旧室');
        expect(tree.面包屑.map((n) => n.ID)).toEqual(['r1', 'm1', 't1', 'l1', 'y1', 'room1']);

        // 顶栏按同一份层级链渲染六层，且每一层点击都跳到对应地图节点
        const onOpenMapLocation = vi.fn();
        render(
            <TopBar
                环境={env}
                world={world}
                timeFormat="传统"
                onOpenMapLocation={onOpenMapLocation}
            />
        );
        const 逐层跳转: Array<[string, string]> = [
            ['沧溟南域', 'r1'],
            ['苍梧山脉', 'm1'],
            ['青溪镇', 't1'],
            ['破瓦巷', 'l1'],
            ['青石小院', 'y1'],
            ['东厢旧室', 'room1']
        ];
        for (const [name, id] of 逐层跳转) {
            onOpenMapLocation.mockClear();
            fireEvent.click(screen.getByText(name));
            expect(onOpenMapLocation).toHaveBeenCalledWith(id);
        }
        // 不能再出现「一个层级用 / 或多个层级拼在一起」的整串
        expect(screen.queryByText('破瓦巷青石小院东厢旧室')).toBeNull();

        // 地图只收录到场所层时，粘连串的「已知场所前缀」仍要能定位——否则主角被画在城镇层，
        // 这正是玩家报的「主角跑到房间层外面」。尾段房间没登记就地补录，不再整串作废。
        const partial = { ...world, 地图层级: world.地图层级.slice(0, 4) } as any;
        const partialChain = 解析标准地点层级链(partial, env).map((c) => c.name);
        expect(partialChain.slice(0, 4)).toEqual(['沧溟南域', '苍梧山脉', '青溪镇', '破瓦巷']);
        expect(partialChain.at(-1)).toBe('青石小院东厢旧室');
        expect(partialChain).not.toContain('破瓦巷青石小院东厢旧室');
    });
});
