/**
 * 真实存档离线体检：把 E2E 跑局导出的完整存档喂给项目真实代码（势力图 / 地图树 / 人物标记 / 门派名录 / 剧情规划），
 * 输出各玩家可见面的真实结果，避免只凭截图或存档原文下结论。
 *
 *   E2E_SAVE_DUMP=.tmp-e2e-out/xianxia-1/save-turn-2.json npx vitest run __tests__/e2eSaveAutopsy.test.ts
 *
 * 未设置 E2E_SAVE_DUMP 时整组用例跳过；设置 E2E_AUTOPSY_ASSERT=1 时把关键结论升级为断言。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { 构建势力关系图数据, 构建势力关系边列表, 构建势力名称索引, 解析势力关系条目, 归类势力关系色调 } from '../utils/worldFactionRelations';
import { 构建地点树 } from '../utils/locationTree';
import { 构建地图人物标记 } from '../utils/mapNpcLocation';
import { 读取同门名录 } from '../utils/sectRoster';
import { 规范化剧情规划状态 } from '../hooks/useGame/storyState';
import { 获取预置物品图片URL } from '../data/presetItemImages';

const DUMP = process.env.E2E_SAVE_DUMP || '';
const STRICT = process.env.E2E_AUTOPSY_ASSERT === '1';

type 存档视图 = {
    state: any;
    role: any;
    env: any;
    world: any;
    social: any[];
    sect: any;
    storyPlan: any;
    story: any;
    history: any[];
};

// 存档记录的字段就在顶层（角色数据 / 环境信息 / 社交 / 世界 / 玩家门派 / 剧情规划 / 历史记录）；兼容早期包一层 `状态` 的写法
const 读取存档视图 = (save: any): 存档视图 => {
    const state = save?.状态 || save?.state || save || {};
    const 取 = (innerKey: string, outerKey: string) => state?.[innerKey] ?? save?.[outerKey];
    return {
        state,
        role: 取('角色', '角色数据') || {},
        env: 取('环境', '环境信息') || {},
        world: 取('世界', '世界') || {},
        social: Array.isArray(取('社交', '社交')) ? 取('社交', '社交') : [],
        sect: 取('玩家门派', '玩家门派') || {},
        storyPlan: 取('剧情规划', '剧情规划'),
        story: 取('剧情', '剧情'),
        history: Array.isArray(save?.历史记录) ? save.历史记录 : []
    };
};

const 取助手对白 = (entry: any): Array<{ sender: string; text: string }> => {
    const logs = entry?.structuredResponse?.logs;
    return (Array.isArray(logs) ? logs : []).map((log: any) => ({ sender: String(log?.sender || '').trim(), text: String(log?.text || '') }));
};

const 对白特征 = /[吧呢吗啊嘛哦哟么][，。！？!?]?$|[？?]|咱们|你们|我们|我说|你说|你懂|他娘的|娘的|难道|凭什么|谁[说让]|别[再急慌乱]|赶紧|少[抱怨说]|省得|还不|才好|发什么|什么癫|不就是|得了|罢了|行不|成不/u;
// 旁白里的直接引语：说/问/道等言说动词后面紧跟一整句引号内容（单个字词的引号如 “柳”字 不算对白）
const 旁白引语特征 = /(?:说|问|答|喊|道|骂|笑|叹|劝|回|应|念|嘀咕|嘟囔|低声|沉声|冷声|接口)[^“「‘『]{0,6}[“「‘『][^”」’』]{6,}[”」’』]/u;
// 旁白里的无引号转述：言说动词 + 逗号/冒号 + 直接接上的话（排除「再说 / 听说 / 据说 / 反问」这类非言说用法）
const 旁白转述特征 = /(?:说道|问道|答道|喊道|骂道|笑道|叹道|劝道|回道|应道|低声道|沉声道|接口道)[，：:]|(?<![再据传听别])说[，：:]|(?<![反质追试])问[，：:]|(?<![感疑])答[，：:]/u;

describe.skipIf(!DUMP)('真实存档离线体检', () => {
    it('输出各玩家可见面的真实结果', () => {
        expect(existsSync(DUMP), `存档导出文件不存在：${DUMP}`).toBe(true);
        const view = 读取存档视图(JSON.parse(readFileSync(DUMP, 'utf-8')));
        const report: Record<string, unknown> = { dump: path.basename(DUMP) };

        // ── 势力关系图 ──
        const 势力列表 = Array.isArray(view.world?.势力列表) ? view.world.势力列表 : [];
        const graph = 构建势力关系图数据(势力列表, view.role?.所属门派ID, view.sect);
        const 名称索引 = 构建势力名称索引(势力列表);
        const 孤立节点 = graph.nodes.filter((node) => !graph.edges.some((edge) => edge.sourceId === node.id || edge.targetId === node.id));
        const 玩家节点 = graph.nodes.find((node) => node.isPlayerFaction);
        const 玩家连线 = 玩家节点 ? graph.edges.filter((edge) => edge.sourceId === 玩家节点.id || edge.targetId === 玩家节点.id) : [];
        const 全部关系条目 = 势力列表.flatMap((item: any, index: number) => {
            const source = String(item?.名称 || `势力${index + 1}`);
            return 解析势力关系条目(item?.关系网, 名称索引).map((rel) => ({ source, ...rel }));
        });
        const 无法解析 = 全部关系条目.filter((rel) => {
            const target = graph.nodes.find((node) => node.id === rel.targetId || node.name === rel.targetName);
            return !target;
        });
        const 色调统计 = graph.edges.reduce<Record<string, number>>((acc, edge) => {
            acc[edge.tone] = (acc[edge.tone] || 0) + 1;
            return acc;
        }, {});
        report.势力图 = {
            节点数: graph.nodes.length,
            连线数: graph.edges.length,
            色调统计,
            孤立节点: 孤立节点.map((node) => node.name),
            玩家势力: 玩家节点 ? { 名称: 玩家节点.name, 连线数: 玩家连线.length, 连线: 玩家连线.map((e) => `${e.sourceName}->${e.targetName}:${e.relation}`) } : '未生成节点',
            关系条目总数: 全部关系条目.length,
            无法解析的条目: 无法解析.slice(0, 20).map((rel) => `${rel.source}->${rel.targetId}:${rel.relation}`),
            无关系网的势力: 势力列表.filter((item: any) => !item?.关系网 || Object.keys(item.关系网 || {}).length === 0).map((item: any) => String(item?.名称 || item?.ID)),
            中立线示例: graph.edges.filter((edge) => edge.tone === 'neutral').slice(0, 12).map((edge) => `${edge.sourceName}->${edge.targetName}:${edge.relation}`)
        };

        // ── 地图落点 ──
        const tree = 构建地点树(view.world, view.env, view.social);
        const 面包屑 = (tree.面包屑 || []).map((node: any) => `${node.层级}:${node.名称}`);
        const 层级统计 = Array.from(tree.节点映射.values()).reduce<Record<string, number>>((acc, node: any) => {
            acc[node.层级] = (acc[node.层级] || 0) + 1;
            return acc;
        }, {});
        const 人物映射 = 构建地图人物标记(tree.根节点 ? [tree.根节点] : [], tree.当前节点?.ID || '', view.social, String(view.role?.姓名 || ''));
        const 人物落点: string[] = [];
        人物映射.forEach((markers, nodeId) => {
            const node = tree.节点映射.get(nodeId);
            markers.forEach((marker) => 人物落点.push(`${marker.player ? '★' : '○'}${marker.name}@${node ? `${node.层级}:${node.名称}` : nodeId}`));
        });
        const 队友 = view.social.filter((npc: any) => npc?.是否队友 === true).map((npc: any) => String(npc?.姓名 || npc?.名称 || ''));
        report.地图 = {
            环境: { 大地点: view.env?.大地点, 中地点: view.env?.中地点, 小地点: view.env?.小地点, 具体地点: view.env?.具体地点 },
            当前节点: tree.当前节点 ? `${tree.当前节点.层级}:${tree.当前节点.名称}` : null,
            面包屑,
            层级统计,
            人物落点,
            队友,
            队友不在地图: 队友.filter((name) => !人物落点.some((entry) => entry.endsWith(`○${name}@`) || entry.includes(`○${name}@`))),
            在场NPC: view.social.filter((npc: any) => npc?.是否在场 === true).map((npc: any) => `${npc?.姓名}(位置路径=${npc?.位置路径 || '无'})`)
        };

        // ── 换章规则 ──
        const plan = 规范化剧情规划状态(view.storyPlan);
        report.换章规则 = plan.换章规则;
        report.当前章目标 = plan.当前章目标;
        report.当前章任务数 = plan.当前章任务.length;
        report.章节 = {
            标题: view.story?.当前章节?.标题,
            当前待解问题: view.story?.当前章节?.当前待解问题,
            下一章预告: view.story?.下一章预告?.标题
        };

        // ── 门派名录 ──
        const 名录 = 读取同门名录(view.sect, { socialList: view.social, world: view.world, factionLedgers: undefined as any });
        report.门派 = {
            名称: view.sect?.名称,
            简介: String(view.sect?.简介 || '').slice(0, 120),
            门规: view.sect?.门规,
            玩家职位: view.sect?.玩家职位,
            名录: 名录.map((member: any) => [member.姓名, member.身份, member.职级 || '', member.职务 || '', member.是否玩家本人 === true ? '主角' : ''].join('|')),
            藏经阁: (Array.isArray(view.sect?.藏经阁列表) ? view.sect.藏经阁列表 : []).map((book: any) => `${book?.名称}|${book?.类型 || ''}|${book?.品质 || ''}|简介=${String(book?.简介 || '').slice(0, 40)}`),
            兑换列表: (Array.isArray(view.sect?.兑换列表) ? view.sect.兑换列表 : []).map((good: any) => `${good?.物品名称}|${good?.类型}|${good?.品质}|效果=${JSON.stringify(good?.使用效果 || null)}`)
        };

        // ── 功法 ──
        report.功法 = (Array.isArray(view.role?.功法列表) ? view.role.功法列表 : []).map((skill: any) => `${skill?.名称}|${skill?.类型}|${skill?.品质}|来源=${skill?.来源 || ''}|描述=${String(skill?.描述 || '').slice(0, 60)}`);

        // ── 物品 / 装备 ──
        const 物品列表 = Array.isArray(view.role?.物品列表) ? view.role.物品列表 : [];
        const 同名统计 = 物品列表.reduce<Record<string, number>>((acc, item: any) => {
            const key = `${item?.名称}|${item?.类型}|${item?.品质}`;
            acc[key] = (acc[key] || 0) + 1;
            return acc;
        }, {});
        const 装备 = view.role?.装备 || {};
        const 装备物品 = Object.values(装备).map((ref: any) => {
            const found = 物品列表.find((item: any) => item?.ID === ref || item?.名称 === ref);
            return { ref: String(ref), found: Boolean(found), 名称: found?.名称, 有预设图: Boolean(found && 获取预置物品图片URL(found?.名称, found?.类型, found?.品质)) };
        });
        report.物品 = {
            物品数: 物品列表.length,
            同名重复: Object.entries(同名统计).filter(([, count]) => count > 1),
            名字带书名号: 物品列表.filter((item: any) => /[《<＜]/.test(String(item?.名称 || ''))).map((item: any) => item?.名称),
            防具: 物品列表.filter((item: any) => item?.类型 === '防具').map((item: any) => `${item?.名称}|${item?.品质}|部位=${item?.当前装备部位 || item?.装备位置 || ''}|预设图=${Boolean(获取预置物品图片URL(item?.名称, item?.类型, item?.品质))}`),
            装备: 装备物品,
            无预设图的物品: 物品列表.filter((item: any) => !获取预置物品图片URL(item?.名称, item?.类型, item?.品质)).map((item: any) => `${item?.名称}|${item?.类型 || ''}|${item?.品质 || ''}`)
        };

        // ── 对白格式 ──
        const 对白统计 = view.history.filter((entry) => entry?.role === 'assistant').map((entry, index) => {
            const logs = 取助手对白(entry);
            const 说话人 = new Set(logs.map((log) => log.sender).filter((sender) => sender && sender !== '旁白' && !/^【?判定/.test(sender)));
            const 旁白行 = logs.filter((log) => !log.sender || log.sender === '旁白').flatMap((log) => log.text.split('\n')).map((line) => line.trim()).filter(Boolean);
            const 旁白含引语 = 旁白行.filter((line) => 旁白引语特征.test(line));
            const 旁白含转述 = 旁白行.filter((line) => !旁白引语特征.test(line) && 旁白转述特征.test(line));
            const 已建档 = new Set(view.social.map((npc: any) => String(npc?.姓名 || '')));
            return {
                回合: index + 1,
                行数: logs.length,
                说话人: Array.from(说话人),
                未建档说话人: Array.from(说话人).filter((name) => !已建档.has(name) && name !== view.role?.姓名),
                旁白行数: 旁白行.length,
                旁白含引语: 旁白含引语.slice(0, 6),
                旁白含转述: 旁白含转述.slice(0, 6),
                口语特征命中: 旁白行.filter((line) => line.length <= 200 && (对白特征.test(line) || (line.match(/[你我]/gu) || []).length >= 2)).length
            };
        });
        report.对白 = 对白统计;

        writeFileSync(DUMP.replace(/\.json$/u, '') + '.autopsy.json', JSON.stringify(report, null, 1), 'utf-8');
        console.log(JSON.stringify(report, null, 1));

        if (STRICT) {
            expect(report.物品, '物品不应有同名重复').toMatchObject({ 同名重复: [] });
            expect((report.物品 as any).名字带书名号, '物品名不应带书名号').toEqual([]);
            expect((report.换章规则 as any).本章完成判定.length, '换章规则应由 AI 生成').toBeGreaterThan(0);
            expect((report.势力图 as any).玩家势力.连线数, '主角所属势力必须有连线').toBeGreaterThan(0);
        }
    });
});

void 构建势力关系边列表;
void 归类势力关系色调;
