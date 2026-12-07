import { describe, expect, it } from 'vitest';
import { 归类势力关系色调, 构建世界显示名解析器, 构建势力关系图数据, 构建势力关系边列表, 规范化势力列表关系网, 校验势力关系完全图 } from '../utils/worldFactionRelations';

describe('world faction relations', () => {
    it('renders faction relation targets as names instead of FCT ids and fills C(n,2) edges', () => {
        const edges = 构建势力关系边列表([
            { ID: 'FCT-001', 名称: '大乾仙朝', 关系网: { 'FCT-002': '敌对', 'FCT-003': '联盟' } },
            { ID: 'FCT-002', 名称: '九幽魔宗', 关系网: { 'FCT-001': '敌对' } },
            { ID: 'FCT-003', 名称: '万法仙盟', 关系网: {} }
        ]);

        // 3 个势力应有 C(3,2) = 3 条线（缺失的一条自动补「中立」）
        expect(edges).toHaveLength(3);
        expect(edges).toEqual(expect.arrayContaining([
            expect.objectContaining({ sourceName: '大乾仙朝', targetName: '九幽魔宗', relation: '敌对' }),
            expect.objectContaining({ sourceName: '大乾仙朝', targetName: '万法仙盟', relation: '联盟' }),
            expect.objectContaining({ sourceName: '九幽魔宗', targetName: '万法仙盟', relation: '中立' })
        ]));
        expect(edges.map(edge => edge.targetName)).not.toContain('FCT-002');
    });

    it('deduplicates mirrored and conflicting relation records to single edge per pair', () => {
        const edges = 构建势力关系边列表([
            { ID: 'FCT-001', 名称: '青云门', 关系网: { 'FCT-002': '友好' } },
            { ID: 'FCT-002', 名称: '四海商会', 关系网: { 'FCT-001': '友好' } }
        ]);

        expect(edges).toHaveLength(1);
        expect(edges[0]).toMatchObject({
            sourceName: '青云门',
            targetName: '四海商会',
            relation: '友好'
        });

        // 当双方一边声称友好、一边声称敌对（含按名称引用）时，仲裁成唯一一条边，绝不绘制两条线
        const conflictResolved = 构建势力关系边列表([
            { ID: 'FCT-001', 名称: '俞氏家族', 关系网: { '青木宗': '友好' } },
            { ID: 'FCT-002', 名称: '青木宗', 关系网: { 'FCT-001': '敌对' } },
            { ID: 'FCT-003', 名称: '万妖渊', 关系网: {} }
        ]);
        expect(conflictResolved).toHaveLength(3);
        const between = conflictResolved.filter(
            (e) => (e.sourceId === 'FCT-001' && e.targetId === 'FCT-002') || (e.sourceId === 'FCT-002' && e.targetId === 'FCT-001')
        );
        expect(between).toHaveLength(1);
        expect(between[0].relation).toBe('敌对');
    });

    it('builds circular graph nodes and red gray green relation colors with exact C(n,2) count', () => {
        const graph = 构建势力关系图数据([
            { ID: 'FCT-001', 名称: '大乾王朝', 关系网: { 'FCT-002': '敌对', 'FCT-003': '中立' } },
            { ID: 'FCT-002', 名称: '九幽魔宗', 关系网: { 'FCT-004': '友好' } },
            { ID: 'FCT-003', 名称: '太玄仙宗', 关系网: {} },
            { ID: 'FCT-004', 名称: '多宝商会', 关系网: {} }
        ]);

        expect(graph.nodes).toHaveLength(4);
        expect(graph.edges).toHaveLength(6); // C(4, 2) = 6
        expect(校验势力关系完全图(graph.nodes.length, graph.edges).valid).toBe(true);
        expect(graph.nodes.every(node => node.x >= 0 && node.x <= 100 && node.y >= 0 && node.y <= 100)).toBe(true);
        expect(graph.edges).toEqual(expect.arrayContaining([
            expect.objectContaining({ sourceName: '大乾王朝', targetName: '九幽魔宗', tone: 'bad' }),
            expect.objectContaining({ sourceName: '大乾王朝', targetName: '太玄仙宗', tone: 'neutral' }),
            expect.objectContaining({ sourceName: '九幽魔宗', targetName: '多宝商会', tone: 'good' })
        ]));
    });

    it('auto-populates neutral edges so 5 factions yield C(5,2)=10 edges', () => {
        const graph = 构建势力关系图数据([
            { ID: 'FCT-001', 名称: '云岫剑宗' },
            { ID: 'FCT-002', 名称: '大乾王朝' },
            { ID: 'FCT-003', 名称: '万宝商会' },
            { ID: 'FCT-004', 名称: '黑风寨' },
            { ID: 'FCT-005', 名称: '青石镇赵家' }
        ]);

        expect(graph.nodes).toHaveLength(5);
        expect(graph.edges).toHaveLength(10);
        expect(graph.edges.every((e) => e.tone === 'neutral')).toBe(true);
        expect(校验势力关系完全图(5, graph.edges).valid).toBe(true);
    });

    it('preserves same-name factions for AI-side diagnosis instead of local merging', () => {
        const graph = 构建势力关系图数据([
            { ID: 'FCT-001', 名称: '大乾皇朝', 实力等级: 6, 当前状态: '边境动荡' },
            { ID: 'FCT-002', 名称: '大乾皇朝', 实力等级: 9, 当前状态: '统治凡俗' },
            { ID: 'FCT-003', 名称: '万宝商会', 实力等级: 7 }
        ]);

        expect(graph.nodes.map(node => node.name)).toEqual(['大乾皇朝', '大乾皇朝', '万宝商会']);
        expect(graph.nodes.map(node => node.id)).toEqual(['FCT-001', 'FCT-002', 'FCT-003']);
    });

    it('maps internal faction and sect ids to visible names and hides unknown ids', () => {
        const resolveName = 构建世界显示名解析器(
            [
                { ID: 'FCT-003', 名称: '万宝商会' },
                { ID: 'sect_yunxiu', 名称: '云岫剑宗' }
            ],
            [
                { ID: 'sect_yunxiu', 名称: '云岫剑宗' }
            ]
        );

        expect(resolveName('FCT-003')).toBe('万宝商会');
        expect(resolveName('sect_yunxiu')).toBe('云岫剑宗');
        expect(resolveName('FCT-404')).toBe('');
        expect(resolveName('sect_missing')).toBe('');
    });

    it('resolves relative 附属/宗主 hierarchy, classifies both as green good tone, and points graph arrows from 附属 to 宗主', () => {
        expect(归类势力关系色调('附属')).toBe('good');
        expect(归类势力关系色调('宗主')).toBe('good');

        const normalized = 规范化势力列表关系网([
            { ID: 'FCT-002', 名称: '青云剑宗', 实力等级: 9, 关系网: { 'FCT-003': '从属' } },
            { ID: 'FCT-003', 名称: '俞氏宗族', 实力等级: 4, 关系网: { 'FCT-002': '从属' } }
        ]);
        expect(normalized[0].关系网).toEqual({ 'FCT-003': '附属' });
        expect(normalized[1].关系网).toEqual({ 'FCT-002': '宗主' });

        const graph = 构建势力关系图数据(normalized);
        expect(graph.edges).toEqual([
            expect.objectContaining({
                sourceId: 'FCT-003',
                sourceName: '俞氏宗族',
                targetId: 'FCT-002',
                targetName: '青云剑宗',
                tone: 'good',
                directed: true
            })
        ]);
    });
});
