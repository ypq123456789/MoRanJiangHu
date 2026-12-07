// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import { safeLocalStorageSetItem } from '../utils/safeStorage';
import { 获取境界配置, 获取境界名称列表, 获取境界层级 } from '../utils/realmConfig';
import { 获取单位境界显示, 规范化修真境界文本 } from '../utils/realmDisplay';
import { 解析装备引用展示名称 } from '../utils/displayText';
import TeamModal from '../components/features/Team/TeamModal';
import EquipmentModal from '../components/features/Equipment/EquipmentModal';
import { 创建开局门派状态, 规范化门派状态 } from '../hooks/useGame/storyState';
import { 构建地点树 } from '../utils/locationTree';
import { 构建地图人物标记 } from '../utils/mapNpcLocation';
import { 同步在场NPC当前位置 } from '../hooks/useGame/responseCommandProcessor';

describe('v2.0.29 UI、宗门、地图与存储回归测试', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('1. safeLocalStorageSetItem 在 QuotaExceededError 时安全降级不抛异常', () => {
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            const err = new Error('Setting the value exceeded the quota.');
            err.name = 'QuotaExceededError';
            throw err;
        });
        expect(() => safeLocalStorageSetItem('moranjianghu.desktopRightDetailWidths.v3', '{"equipment":900}')).not.toThrow();
        expect(safeLocalStorageSetItem('moranjianghu.desktopRightDetailWidths.v3', '{"equipment":900}')).toBe(false);
    });

    it('2. 仙侠境界配置与展示统一使用「炼气」并兼容旧「练气」读取', () => {
        const cfg = 获取境界配置('仙侠' as any);
        const list = 获取境界名称列表(cfg);
        expect(list.some((name) => name.includes('炼气'))).toBe(true);
        expect(list.some((name) => name.includes('练气'))).toBe(false);
        expect(获取境界层级('练气五层', cfg)).toBe(5);
        expect(规范化修真境界文本('练气一层')).toBe('炼气一层');
        expect(获取单位境界显示({ 境界: '练气三层', 境界层级: 3 }, '未明', {
            openingConfig: { 题材模式: '仙侠' }
        })).toBe('炼气三层');
    });

    it('3. TeamModal 与解析工具能正确把 itm_guyucanpei 解析为物品名「古玉残佩」', () => {
        const playerItems = [
            { ID: 'itm_guyucanpei', 名称: '古玉残佩', 类型: '饰品', 品质: '上品', 描述: '残破古玉' }
        ];
        expect(解析装备引用展示名称('itm_guyucanpei', playerItems)).toBe('古玉残佩');

        const character: any = {
            姓名: '杨培强',
            境界: '炼气二层',
            境界层级: 2,
            装备: { 头部: '无', 主武器: '无', 服装: '无', 饰品: 'itm_guyucanpei' },
            物品列表: playerItems,
            功法列表: []
        };
        const { container } = render(
            <TeamModal character={character} teammates={[]} onClose={() => {}} />
        );
        expect(container.textContent).toContain('古玉残佩');
        expect(container.textContent).not.toContain('itm_guyucanpei');
    });

    it('4. EquipmentModal 将佩饰、储物、坐骑统一放在底部三列同行，左右各 6 槽对称', () => {
        const character: any = {
            姓名: '杨培强',
            境界: '炼气二层',
            当前负重: 3,
            最大负重: 50,
            金钱: { 下品灵石: 0, 中品灵石: 0, 上品灵石: 0 },
            装备: {
                头部: '无', 胸部: '无', 盔甲: '无', 内衬: '无', 腿部: '无',
                手部: '无', 足部: '无', 主武器: '无', 副武器: '无', 暗器: '无',
                背部: '无', 腰部: '无', 饰品: '无', 储物: '无', 坐骑: '无'
            },
            物品列表: []
        };
        const { container } = render(
            <EquipmentModal character={character} onClose={() => {}} />
        );
        const groups = container.querySelectorAll('.equipment-slots-group');
        expect(groups).toHaveLength(2);
        expect(groups[0].querySelectorAll('.equipment-slot-card')).toHaveLength(6);
        expect(groups[1].querySelectorAll('.equipment-slot-card')).toHaveLength(6);
        const bottomGrid = container.querySelector('.equipment-bottom-grid');
        expect(bottomGrid).not.toBeNull();
        expect(bottomGrid!.querySelectorAll('.equipment-slot-card')).toHaveLength(3);
        expect(bottomGrid!.textContent).toContain('佩饰');
        expect(bottomGrid!.textContent).toContain('储物');
        expect(bottomGrid!.textContent).toContain('坐骑');
    });

    it('5. 门派只能有 1 名最高层掌门：清理系统补位重名并将多余显式掌门降级为副掌门', () => {
        const normalized = 规范化门派状态({
            ID: '玄衡道院',
            名称: '玄衡道院',
            重要成员: [
                { id: 'sect_auto_0_abc', 姓名: '程子规', 身份: '掌门宗主', 境界: '练气八层' },
                { id: 'npc_leader', 姓名: '钟玉衡', 身份: '掌门', 境界: '筑基后期' },
                { id: 'npc_leader_2', 姓名: '顾玄清', 身份: '宗主', 境界: '筑基中期' },
                { id: 'npc_elder', 姓名: '叶知微', 身份: '长老', 境界: '练气一层' }
            ]
        });
        const leaders = normalized.重要成员.filter((m) => m.身份 === '掌门' || m.身份 === '宗主' || m.身份 === '掌门宗主');
        expect(leaders).toHaveLength(1);
        expect(leaders[0].姓名).toBe('钟玉衡');
        expect(normalized.重要成员.some((m) => m.姓名 === '程子规')).toBe(false);
        expect(normalized.重要成员.find((m) => m.姓名 === '顾玄清')?.身份).toBe('副掌门');
        expect(normalized.重要成员.find((m) => m.姓名 === '叶知微')?.境界).toBe('炼气一层');
    });

    it('6. 聚宝阁与藏经阁随机池按门派/种子多样化抽样，不再局限于固定 4 件/3 本', () => {
        const char: any = { 姓名: '杨培强', 性别: '男', 年龄: 18, 所属门派ID: '玄衡道院', 门派职位: '杂役弟子', 门派贡献: 0 };
        const shopNamesBySeed = new Set<string>();
        const libNamesBySeed = new Set<string>();
        let sampleSect: any;
        for (const seed of [101, 202, 303, 404, 505]) {
            const sect = 创建开局门派状态(char, { 题材模式: '仙侠', 开局生成门派: true, 开局生成同门: true, 开局随机种子: seed } as any);
            sampleSect = sect;
            sect.兑换列表.forEach((item: any) => shopNamesBySeed.add(item.物品名称));
            sect.藏经阁列表.forEach((book: any) => libNamesBySeed.add(book.名称));
        }
        expect(sampleSect.兑换列表.length).toBeGreaterThanOrEqual(5);
        expect(sampleSect.藏经阁列表.length).toBeGreaterThanOrEqual(5);
        expect(shopNamesBySeed.size).toBeGreaterThanOrEqual(10);
        expect(libNamesBySeed.size).toBeGreaterThanOrEqual(10);
    });

    it('7. 地图定位与位置同步始终保留同场队友（女主俞月荷）在当前房间节点', () => {
        const world: any = {
            地图层级: [
                { ID: 'w1', 名称: '太古界', 层级: '寰宇' },
                { ID: 'c1', 名称: '中州大域', 层级: '大地点', 父级ID: 'w1' },
                { ID: 'r1', 名称: '云陵道', 层级: '中地点', 父级ID: 'c1' },
                { ID: 't1', 名称: '落霞城', 层级: '小地点', 父级ID: 'r1' },
                { ID: 'b_inn', 名称: '俞氏大宅', 层级: '区地点', 父级ID: 't1' },
                { ID: 'b_shed', 名称: '破旧柴房', 层级: '区地点', 父级ID: 't1' },
                { ID: 'rm_bed', 名称: '偏厢破榻', 层级: '子地点', 父级ID: 'b_shed' },
                { ID: 'rm_yard', 名称: '荒落前庭', 层级: '子地点', 父级ID: 'b_shed' }
            ]
        };
        const env: any = { 大地点: '中州大域', 中地点: '云陵道', 小地点: '落霞城', 具体地点: '破旧柴房 > 偏厢破榻' };
        const tree = 构建地点树(world, env);
        expect(tree.当前节点?.ID).toBe('rm_bed');

        const heroine = {
            id: 'npc_yu',
            姓名: '俞月荷',
            是否在场: true,
            是否队友: true,
            当前位置: '西街废弃柴房偏厢',
            位置路径: '中州大域 > 云陵道 > 落霞城 > 城西 > 西街废弃柴房偏厢'
        };
        const markers = 构建地图人物标记([tree.根节点!], tree.当前节点!.ID, [heroine], '杨培强');
        expect(markers.get('rm_bed')?.map((m) => m.name)).toEqual(['杨培强', '俞月荷']);

        const synced = 同步在场NPC当前位置([heroine], env, world);
        expect(synced[0].当前位置).toBe('偏厢破榻');
        expect(synced[0].位置路径).toContain('偏厢破榻');
    });
});
