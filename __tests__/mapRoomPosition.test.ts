import { describe, expect, it } from 'vitest';
import { 构建地点树, 补录环境所在房间, 细化环境所在房间 } from '../utils/locationTree';
import { 构建地图人物标记, 收拢房间人物标记 } from '../utils/mapNpcLocation';
import { 同步在场NPC当前位置 } from '../hooks/useGame/responseCommandProcessor';
import { 合并世界基底到开场状态 } from '../hooks/useGame/storyState';
import { 构建地图地点树文本 } from '../utils/mapPromptText';

const node = (ID: string, 名称: string, 层级: string, 父级ID = '') => ({ ID, 名称, 层级, 父级ID });
const layers = [
    node('realm', '太古界', '寰宇'), node('zhou', '沧澜州', '大地点', 'realm'),
    node('town', '青萍镇', '小地点', 'zhou'), node('inn', '客栈', '区地点', 'town'), node('away', '暗室暗格', '子地点', 'inn'),
    node('hut', '泥鳅巷破屋', '区地点', 'town'), node('home', '暗室暗格', '子地点', 'hut')
];
const env = { 大地点: '太古界', 中地点: '沧澜州', 小地点: '青萍镇', 具体地点: '泥鳅巷破屋' } as any;
const world = { 地图层级: layers } as any;
const oldPath = '太古界 > 沧澜州 > 青萍镇 > 泥鳅巷破屋';
const partner = { 姓名: '俞月荷', 是否在场: true, 是否队友: true, 当前地点: '泥鳅巷破屋', 当前位置: '泥鳅巷破屋', 位置路径: oldPath };

describe('开局和旧档的房间定位', () => {
    it('用归属先解开同名父级，再合并同一建筑的重名房间，模型只看到本场所通路', () => {
        const owned = (ID: string, 名称: string, town: string) => ({ ...node(ID, 名称, '子地点', '客栈'), 归属: { 小地点: town } });
        const mixed = { 地图层级: [...layers, node('north', '北镇', '小地点', 'zhou'), node('other', '客栈', '区地点', 'north'),
            { ...owned('s-front', '前厅', '青萍镇'), 连通房间: ['药房'] }, owned('n-front', '前厅', '北镇'),
            owned('n-med', '药房', '北镇'), { ...owned('n-front-2', '前厅', '北镇'), 描述: '石阶' }] } as any;
        const tree = 构建地点树(mixed);
        expect(tree.节点映射.get('s-front')?.父级ID).toBe('inn');
        expect(tree.节点映射.get('n-front')).toMatchObject({ 父级ID: 'other', 描述: '石阶' });
        expect(tree.节点映射.has('n-front-2')).toBe(false);
        expect(构建地图地点树文本(mixed)).not.toContain('通往:');
        const duplicatedRegions = { 地图层级: [node('r', '寰宇', '寰宇'), node('east', '东境', '大地点', 'r'),
            node('west', '西境', '大地点', 'r'), node('a', '同名郡', '中地点', 'east'), node('b', '同名郡', '中地点', 'west'),
            { ...node('town-b', '新镇', '小地点', '同名郡'), 归属: { 大地点: '西境', 中地点: '同名郡', 小地点: '新镇' } }] } as any;
        expect(构建地点树(duplicatedRegions).节点映射.get('town-b')?.父级ID).toBe('b');
    });
    it('名称指向两座同名客栈时，归属不明的旧房间不会变成第一座客栈的唯一房间', () => {
        const ambiguous = { 地图层级: [
            ...layers.filter(n => n.ID !== 'away'), node('north', '北镇', '小地点', 'zhou'),
            node('north-inn', '客栈', '区地点', 'north'), node('unknown-room', '密室', '子地点', '客栈')
        ] } as any;
        const here = { ...env, 具体地点: '客栈' };
        const tree = 构建地点树(ambiguous, here);
        expect(tree.当前节点?.ID).toBe('inn');
        expect(tree.节点映射.get('inn')?.子节点).toHaveLength(0);
        expect(tree.节点映射.get('north-inn')?.子节点).toHaveLength(0);
        const owned = { ...node('owned', '书库', '子地点', '客栈'), 归属: { 小地点: '北镇' } };
        const known = 构建地点树({ 地图层级: [...ambiguous.地图层级, owned] } as any);
        expect(known.节点映射.get('owned')?.父级ID).toBe('north-inn');
        const legacyId = 'location:' + JSON.stringify(['town', '区地点', '旧宅']);
        const legacy = 构建地点树({ 地图层级: [...layers, { 名称: '旧宅', 层级: '区地点', 父级ID: 'town', 归属: { 小地点: '青萍镇' } },
            node('saved-room', '书斋', '子地点', legacyId)] } as any);
        expect(legacy.节点映射.get(legacyId)?.子节点.map(n => n.ID)).toEqual(['saved-room']);
        const unique = 构建地点树({ 地图层级: [...layers, node('study', '书房', '子地点', '泥鳅巷破屋')] } as any);
        expect(unique.节点映射.get('study')?.父级ID).toBe('hut');
    });
    it('补录只接受已定位场所的直接房间，跳过未确认的中间节点不会串房', () => {
        const ambiguous = { ...env, 具体地点: '泥鳅巷破屋 > 未收录分院 > 柴房' };
        expect(补录环境所在房间(world, ambiguous)).toBe(world);
        expect(构建地点树(world, ambiguous).当前节点?.ID).toBe('hut');
        const direct = { ...env, 具体地点: '泥鳅巷破屋 > 柴房' };
        const updated = 补录环境所在房间(world, direct);
        expect(updated.地图层级.at(-1)).toMatchObject({ 名称: '柴房', 父级ID: 'hut' });
        expect(补录环境所在房间(updated, direct)).toBe(updated);
    });
    it('具体地点含镇名时保留这段消歧路径，再次读取仍定位同镇同名房间', () => {
        const duplicated = { 地图层级: [...layers, node('north', '北镇', '小地点', 'zhou'),
            node('north-inn', '客栈', '区地点', 'north'), node('north-room', '暗室暗格', '子地点', 'north-inn')] } as any;
        const companion = { 是否队友: true, 是否在场: true, 位置路径: '北镇 > 客栈 > 暗室暗格' };
        const refined = 细化环境所在房间(duplicated, { 具体地点: '北镇 > 客栈' }, [companion]);
        expect(refined.具体地点).toBe('北镇 > 客栈 > 暗室暗格');
        expect(构建地点树(duplicated, refined as any).当前节点?.ID).toBe('north-room');
    });
    it('场所的唯一历史房间不能冒充当前房间，保留开局写明的室内位置', () => {
        const base = 合并世界基底到开场状态({ 环境: env }, { mapLayers: layers as any, factions: [] });
        expect(base.环境.具体地点).toBe('泥鳅巷破屋');
        expect(构建地点树(world, base.环境).当前节点?.ID).toBe('hut');
        const onSite = { ...partner, 位置路径: oldPath + ' > 暗室暗格', 当前位置: '暗室暗格' };
        expect(构建地点树(world, env, [onSite]).当前节点?.ID).toBe('home');
        expect(构建地点树(world, env, [{ ...onSite, 是否在场: false }]).当前节点?.ID).toBe('hut');
        expect(构建地点树(world, env, [{ ...onSite, 位置路径: '客栈 > 暗室暗格' }]).当前节点?.ID).toBe('hut');
        const explicit = 合并世界基底到开场状态({ 环境: { ...env, 具体地点: '泥鳅巷破屋 > 暗室暗格' } }, { mapLayers: layers as any, factions: [] });
        expect(构建地点树(world, explicit.环境).当前节点?.ID).toBe('home');
    });
    it('同场祖先位置跟随主角细化；离场或有异地证据的人物仍留在原地', () => {
        const actualEnv = { ...env, 具体地点: '泥鳅巷破屋 > 暗室暗格' };
        const remote = { 姓名: '店主', 是否在场: true, 当前位置: '暗室暗格', 位置路径: '客栈 > 暗室暗格' };
        const departed = { 姓名: '守门人', 是否在场: false, 当前位置: '泥鳅巷破屋' };
        const social = [partner, { 姓名: '阿青', 是否在场: true, 当前位置: '太古界' }, remote, departed];
        const tree = 构建地点树(world, actualEnv);
        const people = 构建地图人物标记([tree.根节点!], tree.当前节点!.ID, social, '杨培强');
        expect(people.get('home')?.map(p => p.name)).toEqual(['杨培强', '俞月荷', '阿青']);
        expect(people.get('away')?.map(p => p.name)).toEqual(['店主']);
        expect(people.get('hut')?.map(p => p.name)).toEqual(['守门人']);
        const synced = 同步在场NPC当前位置(social, actualEnv, world);
        expect(synced[0].当前位置).toBe('暗室暗格');
        expect(synced[0].位置路径).toContain('泥鳅巷破屋 > 暗室暗格');
        expect(synced[1].当前位置).toBe('暗室暗格');
        expect(synced[2]).toBe(remote);
        expect(synced[3]).toBe(departed);
    });
    it('多个真实房间且无定位证据时停在场所，同名房间无上级时不任意选一个', () => {
        const twoRooms = { 地图层级: [...layers, node('work', '柴房', '子地点', 'hut')] } as any;
        expect(构建地点树(twoRooms, env).当前节点?.ID).toBe('hut');
        expect(构建地点树(twoRooms, { ...env, 具体地点: '暗室暗格' }).当前节点?.ID).toBe('town');
    });

    it('在场女主的位置字段被改写成未收录房间时仍留在地图当前节点', () => {
        // 地图只收录到客栈，没有「乙字三号房」节点；女主位置路径因此无法精确匹配。
        // 旧实现在这条分支静默 continue，跨回合后女主就从地图上消失。
        const smallWorld = { 地图层级: [
            node('realm', '太古界', '寰宇'),
            node('town', '青萍镇', '小地点', 'realm'),
            node('inn', '翠微客栈', '区地点', 'town')
        ] } as any;
        const smallEnv = { 大地点: '太古界', 中地点: '', 小地点: '青萍镇', 具体地点: '翠微客栈' } as any;
        const tree = 构建地点树(smallWorld, smallEnv);
        const heroine = {
            姓名: '俞月荷', 是否在场: true, 是否队友: true,
            当前位置: '乙字三号房', 位置路径: '翠微客栈 > 乙字三号房'
        };
        const people = 构建地图人物标记([tree.根节点!], tree.当前节点!.ID, [heroine], '杨培强');
        expect(tree.当前节点?.ID).toBe('inn');
        expect(people.get('inn')?.map((item) => item.name)).toContain('俞月荷');

        // 离场人物仍按位置文本判定，不因为解析失败被硬塞进当前房间
        const departed = { ...heroine, 是否在场: false, 当前位置: '顾家地牢', 位置路径: '顾家地牢' };
        const departedPeople = 构建地图人物标记([tree.根节点!], tree.当前节点!.ID, [departed], '杨培强');
        expect(departedPeople.get('inn')?.map((item) => item.name) || []).not.toContain('俞月荷');
    });
});

describe('不在场的 NPC 不会因为正文里开了口就被画进主角房间（真实 AI 局复现）', () => {
    // 2026-12-02 真实 AI 开局：主角在「杂役西厢」，周明、赵顺在东厢互相议论，
    // 变量模型明确写了 是否在场=false、当前位置=东厢。旧逻辑只要 logs 里有某人的对白就判他在场。
    const response = {
        logs: [
            { sender: '周明', content: '走快些吧，这鬼天气冷得邪乎。' },
            { sender: '赵顺', content: '你小声点，没瞧见陈执事屋里的灯到现在还亮着么？' },
            { sender: '周明', content: '走吧走吧，赶紧回东厢把门闩紧了睡觉。' }
        ],
        正文: '隔壁东厢传来周明与赵顺的低声议论。俞月荷坐在你对面，轻声道：夜深了。'
    } as any;
    const 周明 = { 姓名: '周明', 是否在场: false, 当前位置: '东厢', 当前地点: '东厢' };
    const 赵顺 = { 姓名: '赵顺', 是否在场: false, 当前位置: '东厢', 当前地点: '东厢' };
    const 俞月荷 = { 姓名: '俞月荷', 是否在场: true, 当前位置: '杂役西厢', 当前地点: '杂役西厢' };

    it('AI 写明不在场、且记在别的房间的人，仅凭对白 sender 不被翻成在场', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const synced = 同步当前视角在场状态(response, [周明, 赵顺, 俞月荷] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
        expect(synced[1].是否在场).toBe(false);
        expect(synced[2].是否在场).toBe(true);
    });

    it('正文明确写他站在主角眼前时，仍以正文为准改成在场', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const scene = { ...response, 正文: '周明站在你面前，低声说道：师弟，执事在找你。' } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(true);
    });

    it('人就记在主角房间时，开口说话仍推定为在场（不因为缺少正面确认句而被误拦）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const 杨青儿 = { 姓名: '杨青儿', 是否在场: false, 当前位置: '杂役西厢', 当前地点: '杂役西厢' };
        const scene = {
            logs: [{ sender: '杨青儿', content: '兄长，账册已经带来了。' }],
            正文: '杨青儿把账册放在桌上。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [杨青儿] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(true);
    });

    it('不知道主角在哪个房间时不拦，保持修复前的行为', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const synced = 同步当前视角在场状态(response, [{ ...周明 }] as any[], '杨培强');
        expect(synced[0].是否在场).toBe(true);
    });

    it('异地说话只凭「说道」不算现场证据：周明在东厢低声说道，仍不翻成在场', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const scene = {
            logs: [{ sender: '周明', content: '夜深了。' }],
            正文: '周明在东厢低声说道：夜深了。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
    });

    it('正文写明跟着主角走 + 对白：同行证据算现场，翻成在场', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const scene = {
            logs: [{ sender: '周明', content: '师兄慢些，我跟上。' }],
            正文: '周明跟着你向山门走去。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '山门');
        expect(synced[0].是否在场).toBe(true);
    });

    it('「与李四一起用膳」不是跟主角同行：异地 NPC 仍不翻成在场（CodeRabbit round3）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 周明被记在东厢、是否在场=false；正文「与李四一起用膳」命中宽泛同行词「一起」，
        // 但跟的是李四不是主角——没有主角指向的同行句不足以推翻异地保护。
        const scene = {
            logs: [{ sender: '周明', content: '（东厢方向的说话声）' }],
            正文: '周明在东厢与李四一起用膳。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
    });

    it('「与你一起下山」指向主角：同行证据成立，翻成在场', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const scene = {
            logs: [{ sender: '周明', content: '走吧。' }],
            正文: '周明与你一起下山。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '山道');
        expect(synced[0].是否在场).toBe(true);
    });

    it('「跟着您」同样指向主角：同行证据成立（CodeRabbit round4）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const scene = {
            logs: [{ sender: '周明', content: '请小心。' }],
            正文: '周明跟着您向山门走去，低声说道：请小心。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '山门');
        expect(synced[0].是否在场).toBe(true);
    });

    it('「在东厢坐在桌边」是异地动作：现场动词不推翻异地记录（CodeRabbit round4）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 周明记在东厢、不在场；句子里的「坐在」描述的是东厢里的事，
        // 没有任何主角指向——异地保护不被绕过。
        const scene = {
            logs: [{ sender: '周明', content: '夜深了。' }],
            正文: '周明在东厢坐在桌边，低声说道：夜深了。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
    });

    it('对白里的人称不构成主角指向：自称「我」/ 口称「你」都仍按异地处理（CodeRabbit round4 复查）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 「低声说道：我先睡了」的「我」是周明自称、对白喊「师兄你休息吧」的「你」是称呼主角，
        // 都在冒号后的对白片段里——叙事部分没有任何主角指向，异地保护不被对白人称绕过。
        for (const 正文 of [
            '周明在东厢坐在桌边，低声说道：我先睡了。',
            '周明在东厢坐在桌边，低声说道：师兄你早点歇着。',
            '周明在东厢坐在桌边，低声说道：我有一事：夜深了。'
        ]) {
            const scene = {
                logs: [{ sender: '周明', content: '夜深了。' }],
                正文
            } as any;
            const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
            expect(synced[0].是否在场, 正文).toBe(false);
        }
    });

    it('异地动作句不否决后续明确的现场证据：先在东厢、随后来到你面前 → 翻在场（CodeRabbit round5）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 第一句把人钉在东厢（异地动作），第二句明确写他来到主角面前——
        // 后者的现场证据应覆盖异地记录；只有异地动作时才维持缺席。
        const scene = {
            logs: [{ sender: '周明', content: '来了。' }],
            正文: '周明在东厢坐在桌边。随后周明来到你面前。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(true);
    });

    it('整段只有异地动作（多句拼出）仍维持缺席（CodeRabbit round5 对照）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const scene = {
            logs: [{ sender: '周明', content: '夜深了。' }],
            正文: '周明在东厢坐在桌边。周明在东厢翻着账册。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
    });

    it('后续句无地名且无主角指向：仍维持缺席（CodeRabbit round6）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 「周明仍坐在桌边翻账册」不含地名、也没有指向主角——现场词路径与同行路径一致，
        // 都要求主角指向，不能凭「坐在」把异地记录的人翻成在场。
        const scene = {
            logs: [{ sender: '周明', content: '夜深了。' }],
            正文: '周明在东厢坐在桌边。周明仍坐在桌边翻账册。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
    });

    it('引号对白里的动作不是现场证据（CodeRabbit round6）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 「周明隔墙说道「你站在门外等我」」——「站在」在引号对白里，是话术不是动作，
        // 不解除异地保护；「随后周明来到你面前」这类叙事句仍能翻在场。
        const scene = {
            logs: [{ sender: '周明', content: '你站在门外等我。' }],
            正文: '周明在东厢坐在桌边。周明隔墙说道「你站在门外等我」。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
    });

    it('NPC 明确走进主角房间：到达即现场证据，翻成在场（CodeRabbit round6 复查）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 「周明走进杂役西厢」没有「你/我」指向词，但句子点名主角房间 + 走进（非说话现场词）
        // ——到达主角房间本身就是现场证据，异地记录失效。
        const scene = {
            logs: [{ sender: '周明', content: '来了。' }],
            正文: '周明走进杂役西厢。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(true);
    });

    it('点名主角房间的缺席句不算到达（CodeRabbit round6 复查对照）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 「周明离开杂役西厢」也点名了主角房间，但它是缺席句——不构成到达证据。
        const scene = {
            logs: [{ sender: '周明', content: '先走了。' }],
            正文: '周明离开杂役西厢，往东厢去了。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
    });

    it('主角房间名只在对白里出现时不算到达（CodeRabbit round6 二次复查）', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        // 「低声说道：杂役西厢今晚安静」——房间名在对白里，动作「坐在」在异地叙事里，
        // 两者不能拼成到达证据；到达判定只在剔除对白后的叙述文本里查房间名与动作。
        const scene = {
            logs: [{ sender: '周明', content: '杂役西厢今晚安静。' }],
            正文: '周明在东厢坐在桌边，低声说道：杂役西厢今晚安静。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(false);
    });

    it('「短暂跟着」这类被否定的同行句不算现场证据', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const scene = {
            logs: [{ sender: '周明', content: '我就送到这了。' }],
            正文: '周明短暂跟着你走了一段路，便停下了脚步。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '山门');
        expect(synced[0].是否在场).toBe(false);
    });

    it('「站在你面前 … 说道」同时含位置词与说话词：位置词仍算现场证据', async () => {
        const { 同步当前视角在场状态 } = await import('../hooks/useGame/responseCommandProcessor');
        const scene = {
            logs: [{ sender: '周明', content: '师弟，执事在找你。' }],
            正文: '周明站在你面前，低声说道：师弟，执事在找你。'
        } as any;
        const synced = 同步当前视角在场状态(scene, [{ ...周明 }] as any[], '杨培强', '杂役西厢');
        expect(synced[0].是否在场).toBe(true);
    });
});

describe('房间里人物超出单行容量时的聚合标记', () => {
    const 主角 = { name: '杨培强', player: true };
    const 周明 = { name: '周明', player: false };
    const 赵顺 = { name: '赵顺', player: false };
    const 铁牛 = { name: '铁牛', player: false };

    it('容量 1 且房内有主角：主角标记保留，另一个 NPC 收进 +1（旧实现主角点会消失）', () => {
        const 结果 = 收拢房间人物标记([主角, 周明], 1);
        expect(结果.some(marker => marker.player)).toBe(true);
        expect(结果.filter(marker => marker.aggregate).map(marker => marker.name)).toEqual(['+1']);
        expect(结果).toHaveLength(2);
    });

    it('容量 1、房内没有主角：保留第一个 NPC，其余收进 +N', () => {
        const 结果 = 收拢房间人物标记([周明, 赵顺], 1);
        expect(结果.some(marker => marker.player)).toBe(false);
        expect(结果[0]).toMatchObject({ name: '周明' });
        expect(结果[1]).toMatchObject({ name: '+1', aggregate: true });
    });

    it('容量 2、主角 + 2 个 NPC：主角与一个 NPC 保留，另一个收进 +1', () => {
        const 结果 = 收拢房间人物标记([周明, 主角, 赵顺], 2);
        expect(结果[0]).toMatchObject({ name: '杨培强', player: true });
        expect(结果.map(marker => marker.name)).toEqual(['杨培强', '周明', '+1']);
    });

    it('未超出容量时原样返回，不产生聚合标记', () => {
        const 结果 = 收拢房间人物标记([主角, 周明], 3);
        expect(结果.map(marker => marker.name)).toEqual(['杨培强', '周明']);
        expect(结果.some(marker => marker.aggregate)).toBe(false);
    });

    it('聚合标记携带被收拢人物的完整名单，供地图 title 展示', () => {
        const 结果 = 收拢房间人物标记([主角, 周明, 赵顺, 铁牛], 2);
        const 聚合 = 结果.find(marker => marker.aggregate);
        expect(聚合?.聚合名单).toEqual(['赵顺', '铁牛']);
        expect(聚合?.name).toBe('+2');
    });
});

describe('同道队友身份保护（防止场景动作或对白误撤队友）', () => {
    it('留在暗处把风、提议离开枯井、待雾散去与对白提及“离开”都不应撤销已有队友身份', async () => {
        const { 应用同行事实到队伍 } = await import('../hooks/useGame/responseCommandProcessor');
        const 俞月荷 = { id: 'npc_yu', 姓名: '俞月荷', 是否在场: true, 是否队友: true };
        const scene = {
            logs: [{ sender: '俞月荷', text: '外头眼线还未散去，我们先别急着离开。' }],
            正文: [
                '俞月荷留在后门暗处替你把风警戒，低声道：「外头眼线还未散去，我们先别急着离开。」',
                '待门外灰袍修士散去，俞月荷提议离开枯井一同返回前堂。'
            ].join('\n')
        } as any;

        const next = 应用同行事实到队伍(scene, [{ ...俞月荷 }], '杨培强');
        expect(next[0].是否队友).toBe(true);
    });

    it('只有明确分道扬镳或离队退队时才自动撤销队友身份', async () => {
        const { 应用同行事实到队伍 } = await import('../hooks/useGame/responseCommandProcessor');
        const 俞月荷 = { id: 'npc_yu', 姓名: '俞月荷', 是否在场: true, 是否队友: true };
        const scene = {
            logs: [],
            正文: '俞月荷与你在此分道扬镳，各自朝相反方向离去。'
        } as any;

        const next = 应用同行事实到队伍(scene, [{ ...俞月荷 }], '杨培强');
        expect(next[0].是否队友).toBe(false);
    });
});
