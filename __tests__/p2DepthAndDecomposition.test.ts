import { describe, expect, it } from 'vitest';
import { 规范化导演圣经 } from '../models/directorBible';
import { 构建本回合导演简报 } from '../engine/storyV2/sceneBriefBuilder';
import {
    提取伏笔强度列表,
    解析章节节奏指标,
    归类世界规则与边界
} from '../utils/novelDecompositionInsights';

describe('P2 角色12维深度人设与小说拆解结构化洞察', () => {
    it('DirectorCharacterProfile 保留性格反差、欲望软肋、底线与说话反应脚本，并注入导演信息隔离卡', () => {
        const bible = 规范化导演圣经({
            当前幕次: 1,
            宏观分幕大纲: [{ 幕次: 1, 标题: '暗渠突围', 核心矛盾: '宗门搜捕', 主角目标与破局路径: '脱身', 关键势力与人物: ['俞月荷'], 当前状态: '推进中' }],
            核心卡司: [
                {
                    id: 'CAST-001',
                    姓名: '俞月荷',
                    性别: '女',
                    身份与势力: '玄衡仙宗外门弟子',
                    所处层级: 1,
                    生平与过往执念: '旁支出身求自保',
                    表层伪装: '沉静寡言',
                    性格反差: '看似按规矩行事，危急时实则极重私情敢孤注一掷',
                    欲望与软肋: '渴望摆脱家族摆布；软肋是幼弟寄养宗门药堂',
                    不可越底线: '绝不出卖曾立誓相护之人',
                    说话与反应脚本: '语速平稳简短，被试探秘密时会借整理袖口掩饰指尖微颤',
                    真实诉求与利益底线: '求得脱身与立身筹码',
                    隐藏秘密: '暗中掌握李执事私吞灵石的账目残页',
                    初始认知边界: { 已知事实: ['暗渠可通镇外'], 盲区: ['玉佩真实来历'] },
                    是否已登场: true
                }
            ],
            伏笔台账: [
                {
                    id: 'FS-001',
                    类型: '物件',
                    强度: 4,
                    表面载体: '发霉麻绳',
                    底层真相: '普通杂物',
                    状态: '未埋设',
                    建议埋设阶段: '第一幕'
                },
                {
                    id: 'FS-002',
                    类型: '身份暗桩',
                    强度: 9,
                    表面载体: '染血玄衡令角',
                    底层真相: '太傅遇刺当晚有内门长老在场',
                    状态: '未埋设',
                    建议埋设阶段: '第一幕'
                }
            ]
        });

        const brief = 构建本回合导演简报({
            bible,
            turnIndex: 1,
            playerName: '杨培强',
            presentNpcNames: ['俞月荷'],
            gameConfig: {} as any
        });

        // 高强度伏笔 FS-002(9/10) 优先于 FS-001(4/10)
        expect(brief.focusForeshadowId).toBe('FS-002');
        expect(brief.directorBriefText).toContain('强度 9/10');
        expect(brief.knowledgeIsolationText).toContain('性格反差');
        expect(brief.knowledgeIsolationText).toContain('幼弟寄养宗门药堂');
        expect(brief.knowledgeIsolationText).toContain('借整理袖口掩饰指尖微颤');
    });

    it('提取伏笔强度列表能解析并按悬念强度降序排列', () => {
        const list = 提取伏笔强度列表([
            '[强度6/10] 城门守卫夜半换岗｜为何临时换防',
            '[强度10/10] 陆未与林希的死亡羁绊｜为何重生与他同时绑定',
            '无强度标注的旧式线索'
        ]);
        expect(list).toHaveLength(3);
        expect(list[0].强度).toBe(10);
        expect(list[0].内容).toContain('死亡羁绊');
        expect(list[1].强度).toBe(6);
        expect(list[2].强度).toBeNull();
    });

    it('解析章节节奏指标能识别节拍阶段、紧凑度与冲突烈度', () => {
        const metrics = 解析章节节奏指标([
            '[节奏: 冲突升级 -> 高潮突围] 紧凑度8/10｜冲突烈度9/10｜雨夜暗渠追杀后的首次反杀',
            '铺垫 -> 转折'
        ]);
        expect(metrics[0].阶段标签).toBe('冲突升级 -> 高潮突围');
        expect(metrics[0].紧凑度).toBe(8);
        expect(metrics[0].冲突烈度).toBe(9);
        expect(metrics[0].摘要).toContain('首次反杀');
        expect(metrics[1].紧凑度).toBeNull();
    });

    it('归类世界规则与边界能把散落规则梳理成四类卡片', () => {
        const grouped = 归类世界规则与边界(
            ['灵气只在灵脉附近富集', '仙坊交易通行下品灵石', '黑雾林外围常有低阶妖兽', '低阶修士不得越阶动用禁术'],
            ['未满筑基严禁踏入核心秘境']
        );
        expect(grouped.力量规则).toContain('灵气只在灵脉附近富集');
        expect(grouped.禁忌边界.length).toBe(2);
    });
});
