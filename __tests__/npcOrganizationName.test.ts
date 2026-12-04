import { describe, expect, it } from 'vitest';
import { 是否疑似组织名称 } from '../utils/npcName';
import { 规范化社交列表 } from '../hooks/useGame/stateTransforms';
import { 补录公开局外人物 } from '../utils/publicOffscreenNpcs';

describe('组织 / 势力名称识别（玩家反馈：四海金行被解析成人物）', () => {
    it('常见势力 / 门派 / 商号 / 家族名判为组织', () => {
        for (const name of [
            '四海金行', '云剑宗', '玄阴阁', '白沙俞氏', '中衍皇室',
            '青竹帮', '天机阁', '永安镖局', '万宝商会', '听雨楼'
        ]) {
            expect(是否疑似组织名称(name), name).toBe(true);
        }
    });

    it('正常人物姓名不误判（含三字弱后缀名与四字复姓名）', () => {
        for (const name of [
            '俞月荷', '柳如烟', '许怀瑾', '苏景行', '秦砚舟', '顾承岳',
            '秦映雪', '苏昕澜', '顾若衡', '许知微', '周明', '赵顺', '杨青儿',
            // CodeRabbit major：「苏慕堂」三字堂尾、「欧阳明轩」四字复姓，都是合法人名
            '苏慕堂', '欧阳明轩', '上官婉儿', '慕容清'
        ]) {
            expect(是否疑似组织名称(name), name).toBe(false);
        }
    });

    it('代词开头与超长文本不判组织', () => {
        expect(是否疑似组织名称('他们一行人')).toBe(false);
        expect(是否疑似组织名称('这是一个非常长的描述性文本不可能作为姓名使用')).toBe(false);
    });

    it('社交列表里的组织占位条目被清理，人物条目保留', () => {
        const list = 规范化社交列表([
            {
                id: 'npc_auto_wuxing', 姓名: '四海金行', 是否在场: false, 是否队友: false,
                身份: '已知人物', 关系: '已闻其名', 关系状态: '已闻其名', 好感度: 0,
                简介: '俞月荷提到：眼前最要紧的还是今日黄昏四海金行上门逼债的死限。'
            },
            {
                id: 'npc_zhouming', 姓名: '周明', 是否在场: true, 是否队友: false,
                身份: '杂役', 关系: '同门', 关系状态: '同门', 好感度: 5,
                简介: '与主角同屋的杂役。'
            }
        ] as any);
        expect(list.map((npc: any) => npc.姓名)).toEqual(['周明']);
    });

    it('带人物证据的组织同名条目不被误清（对白登场 / 主要角色）', () => {
        const list = 规范化社交列表([
            {
                id: 'npc_dialogue', 姓名: '四海金行', 是否在场: true, 对白登场: true,
                身份: '掌柜', 关系: '相识', 关系状态: '相识', 简介: '四海金行的掌柜，亲自出面。'
            },
            {
                id: 'npc_major', 姓名: '云剑宗', 是否在场: false, 是否主要角色: true,
                身份: '剑客', 关系: '相识', 关系状态: '相识', 简介: '云剑宗出身的主要角色。'
            }
        ] as any);
        expect(list.map((npc: any) => npc.姓名).sort()).toEqual(['云剑宗', '四海金行'].sort());
    });

    it('正文补录不把势力收成「已闻其名」人物（真实复现：四海金行上门逼债）', () => {
        const logs = [{ sender: '俞月荷', text: '眼前最要紧的还是今日黄昏四海金行上门逼债的死限。' }];
        const updates = [{ 姓名: '四海金行', 依据: '今日黄昏四海金行上门逼债的死限' }];
        // 有势力暗账：按名单拦
        const 有暗账 = 补录公开局外人物({
            social: [], logs, playerName: '杨培强',
            directorBible: { 势力暗账: [{ 名称: '四海金行' }] } as any,
            updates
        });
        expect(有暗账.map((npc: any) => npc.姓名)).not.toContain('四海金行');
        // 没有暗账：按组织后缀拦
        const 无暗账 = 补录公开局外人物({ social: [], logs, playerName: '杨培强', updates });
        expect(无暗账.map((npc: any) => npc.姓名)).not.toContain('四海金行');
    });

    it('同句式下真实人物仍正常补录（对照）', () => {
        const logs = [{ sender: '俞月荷', text: '眼前最要紧的还是今日黄昏周明上门逼债的死限。' }];
        const 结果 = 补录公开局外人物({
            social: [], logs, playerName: '杨培强',
            updates: [{ 姓名: '周明', 依据: '今日黄昏周明上门逼债的死限' }]
        });
        expect(结果.map((npc: any) => npc.姓名)).toContain('周明');
    });
});
