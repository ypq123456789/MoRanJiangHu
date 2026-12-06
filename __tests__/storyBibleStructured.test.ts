import { describe, expect, it } from 'vitest';
import { 规范化导演圣经 } from '../models/directorBible';
import { 从状态构建2_0导演圣经, 提取玩家可见世界圣经概览 } from '../engine/storyV2/legacySaveBridge';
import { 提取场景按需世界设定集文本, 构建本回合导演简报 } from '../engine/storyV2/sceneBriefBuilder';

describe('P1 结构化世界设定集 (Story Bible) 与按需检索', () => {
    it('规范化导演圣经能兼容解析世界设定集四类结构并在缺省时保持向后兼容', () => {
        const legacyBible = 规范化导演圣经({ 世界观表层摘要: '旧版摘要' });
        expect(legacyBible.世界观表层摘要).toBe('旧版摘要');
        expect(legacyBible.世界设定集).toBeUndefined();

        const structuredBible = 规范化导演圣经({
            世界观表层摘要: '太古仙界',
            世界设定集: {
                力量法则与禁忌: [
                    {
                        名称: '灵脉聚气律',
                        核心法则: '吸纳天地灵气需过丹田气海炼化',
                        层级或阶段: '炼气/筑基/结丹',
                        禁忌与代价: '强行夺取浊煞灵气必引走火魔劫'
                    }
                ],
                地理风物与特产: [
                    {
                        地域名称: '青霜山脉',
                        所属大区: '北玄洲',
                        风貌与生态: '终年霜雾笼罩的二阶灵脉群山',
                        特产与资源: '冰髓草、寒铁玄晶',
                        禁区与风险: '深处妖王领地含蚀魂寒岚'
                    },
                    {
                        地域名称: '赤砂荒海',
                        所属大区: '南炎域',
                        风貌与生态: '赤炎灵气蒸腾的流沙矿谷',
                        特产与资源: '火铜精金、赤阳石',
                        禁区与风险: '白昼火毒灼烧经脉'
                    }
                ],
                文明社会法则: ['宗门灵石税按季上缴上宗', '仙坊严禁私斗，违者由执法卫当场镇杀'],
                关键奇物台账: [
                    {
                        名称: '太微剑印',
                        品级与类别: '极品传世法宝',
                        当前归属: '玄衡仙宗',
                        已知传闻: '执此印可号令护山大阵',
                        底层秘密: '实际缺了末代祖师血祭封印的关键残角'
                    }
                ]
            }
        });

        expect(structuredBible.世界设定集?.力量法则与禁忌).toHaveLength(1);
        expect(structuredBible.世界设定集?.地理风物与特产).toHaveLength(2);
        expect(structuredBible.世界设定集?.文明社会法则).toHaveLength(2);
        expect(structuredBible.世界设定集?.关键奇物台账).toHaveLength(1);
    });

    it('提取玩家可见世界圣经概览严格屏蔽底层秘密剧透，保留力量/地理/文明/奇物公开展览信息', () => {
        const bible = 规范化导演圣经({
            世界观表层摘要: '修真大世',
            世界设定集: {
                力量法则与禁忌: [{ 名称: '筑基关', 核心法则: '凝液成海', 层级或阶段: '筑基', 禁忌与代价: '灵基受损难再寸进' }],
                地理风物与特产: [{ 地域名称: '清河镇', 风貌与生态: '外门仙坊', 特产与资源: '下品符纸', 禁区与风险: '暗渠伏兵' }],
                文明社会法则: ['执事巡街维序'],
                关键奇物台账: [{ 名称: '残破玉佩', 品级与类别: '古宝', 当前归属: '杨培强', 已知传闻: '遇险微震', 底层秘密: '幕后天尊识海分魂容器' }]
            }
        });

        const overview = 提取玩家可见世界圣经概览(bible);
        expect(overview?.世界设定集?.力量法则与禁忌[0].名称).toBe('筑基关');
        expect(overview?.世界设定集?.地理风物与特产[0].特产与资源).toBe('下品符纸');
        expect(overview?.世界设定集?.文明社会法则[0]).toBe('执事巡街维序');
        expect(overview?.世界设定集?.关键奇物台账[0].名称).toBe('残破玉佩');
        expect(JSON.stringify(overview)).not.toContain('幕后天尊识海分魂容器');
    });

    it('按当前地点与对话线索按需检索对应地理特产与奇物，并在构建本回合导演简报中激活', () => {
        const bible = 规范化导演圣经({
            当前幕次: 1,
            宏观分幕大纲: [{ 幕次: 1, 标题: '风波骤起', 核心矛盾: '暗渠追杀', 主角目标与破局路径: '突围', 关键势力与人物: ['玄衡仙宗'], 当前状态: '推进中' }],
            世界设定集: {
                力量法则与禁忌: [{ 名称: '雷法反噬', 核心法则: '引雷必重创脉络', 层级或阶段: '炼气以上', 禁忌与代价: '神识震荡' }],
                地理风物与特产: [
                    { 地域名称: '东林秘境', 风貌与生态: '古修药圃', 特产与资源: '月华草', 禁区与风险: '残阵绞杀' },
                    { 地域名称: '青霜山脉', 风貌与生态: '冰原雪峰', 特产与资源: '寒铁矿', 禁区与风险: '雪崩寒渊' },
                    { 地域名称: '南溟鬼市', 风貌与生态: '黑市海港', 特产与资源: '幽魂珠', 禁区与风险: '海妖袭击' }
                ],
                文明社会法则: ['仙坊禁私斗'],
                关键奇物台账: [
                    { 名称: '寒霜剑印', 品级与类别: '极品', 当前归属: '薛青梧', 已知传闻: '镇剑阁之宝' },
                    { 名称: '寻灵香炉', 品级与类别: '上品', 当前归属: '李执事', 已知传闻: '可追百里残气' }
                ]
            }
        });

        const recalled = 提取场景按需世界设定集文本(bible, {
            locationNames: ['北玄洲', '青霜山脉'],
            presentNpcNames: ['李执事'],
            queryText: '寻灵香'
        });

        expect(recalled).toContain('青霜山脉');
        expect(recalled).toContain('寒铁矿');
        expect(recalled).not.toContain('东林秘境');
        expect(recalled).toContain('寻灵香炉');

        const brief = 构建本回合导演简报({
            bible,
            turnIndex: 2,
            playerName: '杨培强',
            presentNpcNames: ['李执事'],
            locationNames: ['青霜山脉'],
            queryText: '李执事搜捕',
            gameConfig: {} as any
        });
        expect(brief.directorBriefText).toContain('当前场景世界圣经按需检索');
        expect(brief.directorBriefText).toContain('青霜山脉');
    });

    it('旧档兼容：从状态构建2_0导演圣经也能自动补全结构化世界设定集骨架', () => {
        const bible = 从状态构建2_0导演圣经({
            worldPrompt: '九州混战，灵脉凋零，凡俗朝廷与宗门互相忌惮。',
            world: {
                地图层级: [
                    { ID: 'N1', 名称: '中州', 层级: '大地点', 父级ID: 'N0', 描述: '灵脉重地' } as any
                ],
                势力列表: [
                    { ID: 'F1', 名称: '清风宗', 类型: '门派', 实力等级: 6, 地盘归属: '中州', 描述: '正道小宗', 真实诉求与暗中图谋: '守住灵矿', 对外公开立场: '济世安民' } as any
                ]
            }
        });
        expect(bible.世界设定集?.力量法则与禁忌.length).toBeGreaterThanOrEqual(1);
        expect(bible.世界设定集?.地理风物与特产[0].地域名称).toBe('中州');
    });
});
