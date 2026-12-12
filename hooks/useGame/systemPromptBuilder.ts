import type {
    提示词结构,
    内置提示词条目结构,
    记忆配置结构,
    记忆系统结构,
    游戏设置结构,
    OpeningConfig,
    世界书作用域,
    世界书结构,
    叙事状态结构,
    叙事平静值配置结构
} from '../../types';
import { 规范化记忆配置 } from './memoryUtils';
import { 格式化短期记忆展示文本 } from './memoryUtils';
import { 构建NPC上下文 } from './npcContext';
import { normalizeCanonicalGameTime, 环境时间转标准串, 结构化时间转标准串 } from './timeUtils';
import { 计算游戏历程天数 } from '../../utils/gameTimeJourney';

const 解析标准时间为天数片段 = (raw?: string): { year: number; month: number; day: number; hour: number; minute: number } | null => {
    const canonical = normalizeCanonicalGameTime(raw || '');
    if (!canonical) return null;
    const match = canonical.match(/^(\d{1,6}):(\d{2}):(\d{2}):(\d{2}):(\d{2})$/);
    if (!match) return null;
    return {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
        hour: Number(match[4]),
        minute: Number(match[5])
    };
};
import { 规范化游戏设置, 计算远处联动阈值, 计算当前阈值文本 } from '../../utils/gameSettings';
import {
    构建世界书注入文本,
    构建主剧情世界书作用域,
    世界书本体槽位
} from '../../utils/worldbook';
import { 构建主剧情难度摘要提示词 } from '../../prompts/runtime/promptOwnership';
import { 获取内置提示词槽位内容 } from '../../utils/builtinPrompts';
import { 按功能开关过滤提示词内容, 构建修炼体系附加块, 裁剪修炼体系上下文数据 } from '../../utils/promptFeatureToggles';
import { 构建功法体系协议文本, 数值_功法体系 } from '../../prompts/stats/kungfu';
import { 构建主剧情COT内容 } from '../../prompts/core/cot';
import { 核心_输出格式, 构建正文输出格式 } from '../../prompts/core/format';
import { 构建女主主COT内容 } from '../../prompts/core/cotHeroine';
import { 写作_风格 } from '../../prompts/writing/style';
import { 写作_要求 } from '../../prompts/writing/requirements';
import { 是否内置提示词原文 } from '../../utils/builtinPromptSync';
import { 构建经典剧情提示词状态 } from './classicStoryContext';
import { 提取叙事约束块, 是否有叙事约束 } from '../../utils/narrativeConstraint';
import {
    构建运行时提示词池,
    剥离NoControl关联提示词,
    规范化比较文本,
    酒馆预设模式可用,
} from './promptRuntime';
import { 构建AI角色声明提示词 } from '../../prompts/runtime/roleIdentity';
import { 提取可保护的主角姓名 } from '../../utils/protagonistNameGuard';
import {
    构建字数要求提示词,
    构建免责声明输出要求提示词,
    获取输出协议提示词,
    获取行动选项提示词
} from '../../prompts/runtime/protocolDirectives';
import { 规范化环境信息 } from './stateTransforms';
import {
    规范化剧情状态,
    规范化剧情规划状态,
    规范化女主剧情规划状态,
    规范化同人剧情规划状态,
    规范化同人女主剧情规划状态,
    规范化世界状态,
    规范化战斗状态,
    是否有效地图层级节点
} from './storyState';
import { 构建地图空间场景 } from '../../utils/mapSpatial';
import { 构建地图上下文提示词 } from '../../utils/mapPromptText';
import { 构建同人运行时提示词包, 应用境界体系区块替换 } from '../../prompts/runtime/fandom';
import { 构建女主剧情规划协议 } from '../../prompts/core/heroinePlan';
import { 构建女主规划专项提示词 } from '../../prompts/core/heroinePlanCot';
import { 核心_境界体系 } from '../../prompts/core/realm';
import { 构建题材模式提示词 } from '../../prompts/runtime/openingConfig';
import { 构建女性姓名候选提示词, 收集女性姓名候选已用名 } from '../../utils/femaleNameCandidatePrompt';
import { 构建模板姓名黑名单提示词 } from '../../utils/templateNameBlacklist';
import { 构建角色金钱显示快照 } from '../../utils/currencyDisplay';
import { 构建货币快照, 构建货币参考注入, 构建当前地点汇率快照 } from '../../prompts/runtime/currencyReference';
import { 获取展开货币系统 } from '../../utils/apiConfig';
import { 获取题材风味档案 } from '../../utils/topicFlavorProfiles';
import { 解析视觉年龄 } from '../../utils/visualAge';

export type 运行时提示词状态 = {
    当前启用: boolean;
    原始启用: boolean;
    受运行时接管: boolean;
    运行时注入: boolean;
};

export type 系统提示词上下文片段 = {
    叙事约束提示词: string;
    AI角色声明: string;
    worldPrompt: string;
    地图建筑状态: string;
    同人设定摘要: string;
    境界体系提示词: string;
    otherPrompts: string;
    难度设置提示词: string;
    叙事人称提示词: string;
    字数设置提示词: string;
    COT提示词: string;
    格式提示词: string;
    文风提示词: string;
    输出协议提示词: string;
    字数要求提示词: string;
    免责声明输出提示词: string;
    离场NPC档案: string;
    长期记忆: string;
    中期记忆: string;
    在场NPC档案: string;
    剧情安排: string;
    女主剧情规划状态: string;
    世界状态: string;
    环境状态: string;
    角色状态: string;
    战斗状态: string;
    门派状态: string;
    任务状态: string;
    约定状态: string;
    叙事状态: string;
};

export type 系统提示词构建结果 = {
    systemPrompt: string;
    shortMemoryContext: string;
    runtimePromptStates: Record<string, 运行时提示词状态>;
    contextPieces: 系统提示词上下文片段;
};

type 系统提示词构建参数 = {
    promptPool: 提示词结构[];
    memoryData: 记忆系统结构;
    socialData: any[];
    statePayload: any;
    gameConfig: 游戏设置结构;
    memoryConfig: 记忆配置结构;
    fallbackPlayerName?: string;
    builtinPromptEntries?: 内置提示词条目结构[];
    worldbooks?: 世界书结构[];
    worldEvolutionEnabled: boolean;
    options?: {
        禁用中期长期记忆?: boolean;
        禁用短期记忆?: boolean;
        禁用世界演变分流?: boolean;
        禁用行动选项提示词?: boolean;
        注入剧情推动协议?: boolean;
        注入女主剧情规划协议?: boolean;
        世界书作用域?: 世界书作用域[];
        世界书附加文本?: string[];
        openingConfig?: OpeningConfig;
        强制剧情COT提示词ID?: string;
    };
};

const 格式化展示上下文 = <T,>(value: T): T => {
    if (Array.isArray(value)) {
        return value.map((item, index) => {
            const formatted = 格式化展示上下文(item);
            if (formatted && typeof formatted === 'object' && !Array.isArray(formatted)) {
                return {
                    [`[${index}]`]: index,
                    ...(formatted as Record<string, unknown>)
                };
            }
            return formatted;
        }) as T;
    }
    if (!value || typeof value !== 'object') return value;
    const entries = Object.entries(value as Record<string, unknown>)
        .filter(([key]) => key !== '索引')
        .map(([key, child]) => [key, 格式化展示上下文(child)]);
    return Object.fromEntries(entries) as T;
};

const 序列化展示上下文 = (value: unknown): string => JSON.stringify(
    格式化展示上下文(value),
    null,
    2
).replace(
    /^(\s*)"(\[\d+\])":\s*\d+,?$/gm,
    '$1"$2"'
);

const 树状上下文缩进 = (depth: number): string => '  '.repeat(depth);

const 树状上下文为空 = (value: unknown): boolean => {
    if (value == null) return true;
    if (typeof value === 'string') return value.trim().length <= 0;
    if (typeof value === 'number') return !Number.isFinite(value);
    if (typeof value === 'boolean') return false;
    if (Array.isArray(value)) {
        return value.every((item) => 树状上下文为空(item));
    }
    if (typeof value === 'object') {
        return Object.entries(value as Record<string, unknown>)
            .filter(([key]) => key !== '索引')
            .every(([, child]) => 树状上下文为空(child));
    }
    return false;
};

const 格式化树状上下文标量 = (value: unknown): string => {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
    if (typeof value === 'boolean') return value ? '是' : '否';
    return '';
};

const 树状上下文对象摘要键 = [
    '标题',
    '事件名',
    '镜头标题',
    '阶段名',
    '分歧线名',
    '女主姓名',
    '姓名',
    '对象',
    '名称',
    '类型'
];

const 读取树状上下文对象摘要 = (
    value: Record<string, unknown>,
    index: number
): { key: string; label: string } => {
    for (const key of 树状上下文对象摘要键) {
        const text = 格式化树状上下文标量(value[key]);
        if (text) {
            return {
                key,
                label: `[${index}] ${key}: ${text}`
            };
        }
    }
    return {
        key: '',
        label: `[${index}]`
    };
};

const 追加树状上下文行 = (
    lines: string[],
    label: string,
    value: unknown,
    depth: number
) => {
    if (树状上下文为空(value)) return;
    const indent = 树状上下文缩进(depth);

    if (Array.isArray(value)) {
        const items = value.filter((item) => !树状上下文为空(item));
        if (items.length <= 0) return;
        const scalarArray = items.every((item) => (
            item == null
            || typeof item === 'string'
            || typeof item === 'number'
            || typeof item === 'boolean'
        ));
        if (scalarArray) {
            const text = items
                .map((item) => 格式化树状上下文标量(item))
                .filter(Boolean)
                .join('；');
            if (text) {
                lines.push(`${indent}${label}: ${text}`);
            }
            return;
        }
        lines.push(`${indent}${label}:`);
        items.forEach((item, index) => {
            if (item && typeof item === 'object' && !Array.isArray(item)) {
                const record = item as Record<string, unknown>;
                const summary = 读取树状上下文对象摘要(record, index);
                lines.push(`${树状上下文缩进(depth + 1)}- ${summary.label}`);
                Object.entries(record)
                    .filter(([key, child]) => key !== '索引' && key !== summary.key && !树状上下文为空(child))
                    .forEach(([key, child]) => {
                        追加树状上下文行(lines, key, child, depth + 2);
                    });
                return;
            }
            const text = 格式化树状上下文标量(item);
            if (text) {
                lines.push(`${树状上下文缩进(depth + 1)}- ${text}`);
            }
        });
        return;
    }

    if (value && typeof value === 'object') {
        const entries = Object.entries(value as Record<string, unknown>)
            .filter(([key, child]) => key !== '索引' && !树状上下文为空(child));
        if (entries.length <= 0) return;
        lines.push(`${indent}${label}:`);
        entries.forEach(([key, child]) => {
            追加树状上下文行(lines, key, child, depth + 1);
        });
        return;
    }

    const text = 格式化树状上下文标量(value);
    if (text) {
        lines.push(`${indent}${label}: ${text}`);
    }
};

const 序列化树状上下文 = (value: unknown): string => {
    const lines: string[] = [];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        Object.entries(value as Record<string, unknown>)
            .filter(([key, child]) => key !== '索引' && !树状上下文为空(child))
            .forEach(([key, child]) => {
                追加树状上下文行(lines, key, child, 0);
            });
        return lines.join('\n').trim();
    }
    追加树状上下文行(lines, '内容', value, 0);
    return lines.join('\n').trim();
};

const 包装树状上下文 = (title: string, value: unknown): string => {
    const body = 序列化树状上下文(value);
    return `【${title}】\n${body || '无'}`;
};

const 剥离真实模式专项审计 = (content: string): string => {
    const source = typeof content === 'string' ? content : '';
    if (!source) return '';
    return source
        .replace(
            /\n### 真实模式（Real Mode）专项审计[\s\S]*?(?=\n### |\n## |\n<think>|\n<COT预思考协议>|$)/,
            '\n'
        )
        .replace(/\n{3,}/g, '\n\n')
        .trim();
};

const 主剧情剥离提示词ID = new Set([
    'core_story',
    'core_heroine_plan',
    'core_heroine_plan_ntl',
    'core_heroine_plan_cot',
    'core_heroine_plan_cot_ntl',
    'stat_world_evo'
]);

export const 构建系统提示词 = ({
    promptPool,
    memoryData,
    socialData,
    statePayload,
    gameConfig,
    memoryConfig,
    fallbackPlayerName,
    builtinPromptEntries,
    worldbooks,
    worldEvolutionEnabled,
    options
}: 系统提示词构建参数): 系统提示词构建结果 => {
    const 构建环境状态文本 = (payload: any) => {
        const source = payload || {};
        const env = 规范化环境信息(source?.环境);
        const role = source?.角色 && typeof source.角色 === 'object' ? source.角色 : {};
        const 开局锚点原始 = typeof source?.游戏初始时间 === 'string' ? source.游戏初始时间.trim() : '';
        const 开局时间标准串 = (() => {
            const canonical = normalizeCanonicalGameTime(开局锚点原始);
            return canonical || 开局锚点原始 || '';
        })();
        const 当前时间标准串 = 环境时间转标准串(env) || '';
        const 已游玩天数 = (() => {
            const currentPiece = 解析标准时间为天数片段(当前时间标准串);
            const initialPiece = 解析标准时间为天数片段(开局时间标准串);
            if (!currentPiece || !initialPiece) return 0;
            return 计算游戏历程天数(currentPiece, initialPiece);
        })();
        const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
        const 取数值 = (value: any, fallback: number = 0) => (
            typeof value === 'number' && Number.isFinite(value) ? value : fallback
        );
        const 当前坐标X = typeof role?.当前坐标X === 'number' && Number.isFinite(role.当前坐标X) ? role.当前坐标X : 0;
        const 当前坐标Y = typeof role?.当前坐标Y === 'number' && Number.isFinite(role.当前坐标Y) ? role.当前坐标Y : 0;
        const 节日原始 = env?.节日 && typeof env.节日 === 'object' ? env.节日 : null;
        const 天气原始: any = env?.天气 && typeof env.天气 === 'object' ? env.天气 : {};
        const 环境变量列表原始 = Array.isArray(env?.环境变量)
            ? env.环境变量
            : (env?.环境变量 && typeof env.环境变量 === 'object' ? [env.环境变量] : []);
        const 天气结束日期 = (() => {
            if (typeof 天气原始?.结束日期 === 'string') {
                const canonical = normalizeCanonicalGameTime(天气原始.结束日期);
                return canonical || 天气原始.结束日期;
            }
            const structured = 结构化时间转标准串(天气原始?.结束日期);
            if (structured) {
                const canonical = normalizeCanonicalGameTime(structured);
                return canonical || structured;
            }
            const fallback = 环境时间转标准串(env);
            return fallback || '';
        })();
        const orderedEnv = {
            时间: 当前时间标准串,
            开局时间: 开局时间标准串,
            已游玩天数: 已游玩天数,
            大地点: 取文本(env?.大地点),
            中地点: 取文本(env?.中地点),
            小地点: 取文本(env?.小地点),
            具体地点: 取文本(env?.具体地点),
            当前坐标: `[${当前坐标X},${当前坐标Y}]`,
            节日: 节日原始
                ? {
                    名称: 取文本(节日原始?.名称),
                    简介: 取文本(节日原始?.简介),
                    效果: 取文本(节日原始?.效果)
                }
                : null,
            天气: {
                天气: 取文本(天气原始?.天气),
                结束日期: 天气结束日期
            },
            环境变量: 环境变量列表原始
                .map((item: any, idx: number) => ({
                    索引: idx,
                    名称: 取文本(item?.名称),
                    描述: 取文本(item?.描述),
                    效果: 取文本(item?.效果)
                }))
                .filter((item: any) => item.名称 || item.描述 || item.效果)
        };
        return 包装树状上下文('当前环境', orderedEnv);
    };

    const 构建角色状态文本 = (payload: any) => {
        const source = payload || {};
        const role = source?.角色 && typeof source.角色 === 'object' ? source.角色 : {};
        const 启用饱腹口渴系统 = 规范化游戏设置(gameConfig).启用饱腹口渴系统 !== false;
        const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
        const 取数值 = (value: any, fallback: number = 0) => (
            typeof value === 'number' && Number.isFinite(value) ? value : fallback
        );
        const 取数组 = (value: any) => (Array.isArray(value) ? value : []);
        const 天赋列表 = 取数组(role?.天赋列表).map((item: any) => ({
            名称: 取文本(item?.名称),
            描述: 取文本(item?.描述),
            效果: 取文本(item?.效果)
        }));
        const 出身背景原始 = role?.出身背景 && typeof role.出身背景 === 'object' ? role.出身背景 : {};
        const 出身背景 = {
            名称: 取文本(出身背景原始?.名称),
            描述: 取文本(出身背景原始?.描述),
            效果: 取文本(出身背景原始?.效果)
        };
        const 金钱原始 = role?.金钱 && typeof role.金钱 === 'object' ? role.金钱 : {};
        const 运行时配置 = openingConfig || source?.开局配置 || source?.openingConfig;
        const 题材风味 = 获取题材风味档案(运行时配置);
        const 是否仙侠题材 = 题材风味.group === 'xianxia';
        const 展开货币 = 获取展开货币系统(运行时配置?.modeRuntimeProfile);
        let 金钱: Record<string, any>;
        if (展开货币 && 金钱原始.货币桶) {
            金钱 = {
                ...构建货币快照(金钱原始.货币桶, 展开货币),
                写入说明: '真实写入仍使用 角色.金钱；多货币系统下使用 角色.金钱.货币桶。'
            };
        } else {
            金钱 = {
                ...构建角色金钱显示快照(金钱原始, 运行时配置, role),
                写入说明: '真实写入仍使用 角色.金钱；程序兼容 baseAmount 与旧三层字段。'
            };
        }
        const 装备原始 = role?.装备 && typeof role.装备 === 'object' ? role.装备 : {};
        const 装备 = {
            头部: 取文本(装备原始?.头部),
            胸部: 取文本(装备原始?.胸部),
            盔甲: 取文本(装备原始?.盔甲),
            内衬: 取文本(装备原始?.内衬),
            腿部: 取文本(装备原始?.腿部),
            手部: 取文本(装备原始?.手部),
            足部: 取文本(装备原始?.足部),
            主武器: 取文本(装备原始?.主武器),
            副武器: 取文本(装备原始?.副武器),
            暗器: 取文本(装备原始?.暗器),
            背部: 取文本(装备原始?.背部),
            腰部: 取文本(装备原始?.腰部),
            饰品: 取文本(装备原始?.饰品),
            储物: 取文本(装备原始?.储物),
            坐骑: 取文本(装备原始?.坐骑)
        };
        const 主角视觉年龄 = 解析视觉年龄({
            openingConfig,
            actualAge: role?.年龄,
            explicitVisualAge: role?.外观年龄,
            realmLevel: role?.境界层级,
            realmText: role?.境界,
            identity: [role?.称号, role?.出身背景?.名称].filter(Boolean).join(' / '),
            appearance: role?.外貌,
            clothing: Object.values(装备).filter(Boolean).join('，'),
            bio: [role?.性格, role?.出身背景?.描述].filter(Boolean).join('；'),
            race: role?.种族,
            species: role?.血统,
            additionalTexts: [role?.灵根, role?.灵根资质, role?.性转记录]
        });
        const 玩家BUFF列表 = 取数组(role?.玩家BUFF).map((item: any) => {
            const raw = item && typeof item === 'object' ? item : {};
            return {
                名称: 取文本(raw?.名称),
                描述: 取文本(raw?.描述),
                效果: 取文本(raw?.效果),
                结束时间: 取文本(raw?.结束时间)
            };
        });
        const 突破条件列表 = 取数组(role?.突破条件).map((item: any) => {
            const raw = item && typeof item === 'object' ? item : {};
            return {
                名称: 取文本(raw?.名称),
                描述: 取文本(raw?.描述),
                要求: 取文本(raw?.要求),
                当前进度: 取文本(raw?.当前进度)
            };
        });
        const 技艺列表 = 取数组(role?.技艺).map((item: any) => {
            const raw = item && typeof item === 'object' ? item : {};
            return {
                名称: 取文本(raw?.名称),
                等级: 取文本(raw?.等级),
                熟练度: 取数值(raw?.熟练度),
                描述: 取文本(raw?.描述)
            };
        });
        const 功法列表 = 取数组(role?.功法列表).map((item: any) => {
            const raw = item && typeof item === 'object' ? item : {};
            const 附带效果 = 取数组(raw?.附带效果).map((effect: any) => ({
                名称: 取文本(effect?.名称),
                触发概率: 取文本(effect?.触发概率),
                持续时间: 取文本(effect?.持续时间),
                数值参数: 取文本(effect?.数值参数),
                生效间隔: 取文本(effect?.生效间隔)
            }));
            const 被动修正 = 取数组(raw?.被动修正).map((passive: any) => ({
                属性名: 取文本(passive?.属性名),
                数值: 取数值(passive?.数值),
                类型: 取文本(passive?.类型)
            }));
            const 重数描述映射 = 取数组(raw?.重数描述映射).map((stage: any) => ({
                重数: 取数值(stage?.重数),
                描述: 取文本(stage?.描述)
            }));
            const 境界特效 = 取数组(raw?.境界特效).map((feature: any) => ({
                解锁重数: 取数值(feature?.解锁重数),
                描述: 取文本(feature?.描述)
            }));
            return {
                ID: 取文本(raw?.ID),
                名称: 取文本(raw?.名称),
                描述: 取文本(raw?.描述),
                类型: 取文本(raw?.类型),
                品质: 取文本(raw?.品质),
                来源: 取文本(raw?.来源),
                当前重数: 取数值(raw?.当前重数),
                最高重数: 取数值(raw?.最高重数),
                当前熟练度: 取数值(raw?.当前熟练度),
                升级经验: 取数值(raw?.升级经验),
                突破条件: 取文本(raw?.突破条件),
                境界限制: 取文本(raw?.境界限制),
                大成方向: 取文本(raw?.大成方向),
                圆满效果: 取文本(raw?.圆满效果),
                武器限制: 取数组(raw?.武器限制),
                消耗类型: 是否仙侠题材 && 取文本(raw?.消耗类型) === '内力' ? '灵力' : 取文本(raw?.消耗类型),
                消耗数值: 取数值(raw?.消耗数值),
                施展耗时: 取文本(raw?.施展耗时),
                冷却时间: 取文本(raw?.冷却时间),
                基础伤害: 取数值(raw?.基础伤害),
                加成属性: 取文本(raw?.加成属性),
                加成系数: 取数值(raw?.加成系数),
                内力系数: 取数值(raw?.内力系数),
                伤害类型: 取文本(raw?.伤害类型),
                目标类型: 取文本(raw?.目标类型),
                最大目标数: 取数值(raw?.最大目标数),
                重数描述映射,
                附带效果,
                被动修正,
                境界特效
            };
        });

        const 使用旧内力兜底灵力 = 取数值(role?.最大灵力) <= 0 && 取数值(role?.最大内力) > 0;
        const 当前灵力值 = 使用旧内力兜底灵力 ? 取数值(role?.当前内力) : 取数值(role?.当前灵力);
        const 最大灵力值 = 使用旧内力兜底灵力 ? 取数值(role?.最大内力) : 取数值(role?.最大灵力);
        const 含仙侠字段 = 是否仙侠题材
            || Boolean(取文本(role?.灵根) || 取文本(role?.灵根资质) || 取文本(role?.丹田状态) || 取文本(role?.道基状态))
            || role?.当前灵力 !== undefined
            || role?.最大灵力 !== undefined;
        const orderedRole = {
            姓名: 取文本(role?.姓名),
            性别: 取文本(role?.性别),
            年龄: 取数值(role?.年龄),
            外观年龄: typeof role?.外观年龄 === 'number' ? role.外观年龄 : 取文本(role?.外观年龄),
            视觉年龄: 主角视觉年龄.visualAgeLabel,
            视觉年龄约束: 主角视觉年龄.narrativeConstraints.join('；'),
            出生日期: 取文本(role?.出生日期),
            外貌: 取文本(role?.外貌),
            性格: 取文本(role?.性格),
            称号: 取文本(role?.称号),
            境界: 取文本(role?.境界),
            境界层级: 取数值(role?.境界层级, 1),
            ...(含仙侠字段 ? {
                灵根: 取文本(role?.灵根),
                灵根资质: 取文本(role?.灵根资质),
                丹田状态: 取文本(role?.丹田状态),
                道基状态: 取文本(role?.道基状态),
            } : {}),
            天赋列表,
            出身背景,
            所属门派ID: 取文本(role?.所属门派ID),
            门派职位: 取文本(role?.门派职位),
            门派贡献: 取数值(role?.门派贡献),
            金钱,
            当前精力: 取数值(role?.当前精力),
            最大精力: 取数值(role?.最大精力),
            ...(是否仙侠题材 ? {
                当前灵力: 当前灵力值,
                最大灵力: 最大灵力值,
                当前神识: 取数值(role?.当前神识),
                最大神识: 取数值(role?.最大神识),
                心魔值: 取数值(role?.心魔值),
                功德: 取数值(role?.功德),
                业力: 取数值(role?.业力),
            } : {
                当前内力: 取数值(role?.当前内力),
                最大内力: 取数值(role?.最大内力),
                ...(含仙侠字段 ? {
                    当前灵力: 取数值(role?.当前灵力),
                    最大灵力: 取数值(role?.最大灵力),
                    当前神识: 取数值(role?.当前神识),
                    最大神识: 取数值(role?.最大神识),
                } : {})
            }),
            ...(启用饱腹口渴系统 ? {
                当前饱腹: 取数值(role?.当前饱腹),
                最大饱腹: 取数值(role?.最大饱腹),
                当前口渴: 取数值(role?.当前口渴),
                最大口渴: 取数值(role?.最大口渴)
            } : {}),
            当前负重: 取数值(role?.当前负重),
            最大负重: 取数值(role?.最大负重),
            当前坐标X: 取数值(role?.当前坐标X),
            当前坐标Y: 取数值(role?.当前坐标Y),
            力量: 取数值(role?.力量),
            敏捷: 取数值(role?.敏捷),
            体质: 取数值(role?.体质),
            根骨: 取数值(role?.根骨),
            悟性: 取数值(role?.悟性),
            福源: 取数值(role?.福源),
            头部当前血量: 取数值(role?.头部当前血量),
            头部最大血量: 取数值(role?.头部最大血量),
            头部状态: 取文本(role?.头部状态),
            胸部当前血量: 取数值(role?.胸部当前血量),
            胸部最大血量: 取数值(role?.胸部最大血量),
            胸部状态: 取文本(role?.胸部状态),
            腹部当前血量: 取数值(role?.腹部当前血量),
            腹部最大血量: 取数值(role?.腹部最大血量),
            腹部状态: 取文本(role?.腹部状态),
            左手当前血量: 取数值(role?.左手当前血量),
            左手最大血量: 取数值(role?.左手最大血量),
            左手状态: 取文本(role?.左手状态),
            右手当前血量: 取数值(role?.右手当前血量),
            右手最大血量: 取数值(role?.右手最大血量),
            右手状态: 取文本(role?.右手状态),
            左腿当前血量: 取数值(role?.左腿当前血量),
            左腿最大血量: 取数值(role?.左腿最大血量),
            左腿状态: 取文本(role?.左腿状态),
            右腿当前血量: 取数值(role?.右腿当前血量),
            右腿最大血量: 取数值(role?.右腿最大血量),
            右腿状态: 取文本(role?.右腿状态),
            装备,
            物品列表: 取数组(role?.物品列表).map((item: any) => (
                item && typeof item === 'object'
                    ? { ...item }
                    : { 名称: 取文本(item) }
            )),
            功法列表,
            技艺: 技艺列表,
            当前经验: 取数值(role?.当前经验),
            升级经验: 取数值(role?.升级经验),
            玩家BUFF: 玩家BUFF列表,
            突破条件: 突破条件列表
        };

        const 主角姓名 = 提取可保护的主角姓名(role);
        // 群像场景最容易出现「AI 给主角乱起名」：把姓名锚点贴在角色数据最前面，
        // 让模型在最靠近输出的位置再确认一次主角是谁。
        const 主角身份锚点 = 主角姓名
            ? [
                '【主角身份锚点】',
                `- 本局主角（玩家角色）唯一姓名：${主角姓名}。`,
                '- 群像、多角色同场、对白密集的场景中，主角仍然只叫这个名字：不得给主角另起名字、化名、绰号，也不得替换成任何 NPC 的名字。',
                '- NPC 称呼主角时使用这个名字或对应身份称呼（如“师兄”“掌柜”），不得凭空新造姓名。',
                '- 主角不在社交列表中：不要为主角新建 NPC 档案，也不要把主角的言行写到别的角色名下。'
            ].join('\n')
            : '';

        return [
            主角身份锚点,
            包装树状上下文('用户角色数据', 裁剪修炼体系上下文数据(orderedRole, normalizedGameConfig))
        ].filter(Boolean).join('\n\n');
    };
    const 归一化文本 = (value: any) => (
        typeof value === 'string'
            ? value.trim().replace(/\s+/g, '').toLowerCase()
            : ''
    );
    const 构建世界状态文本 = (payload: any) => {
        const world = 规范化世界状态(payload?.世界);
        const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
        const 取数组 = (value: any) => (Array.isArray(value) ? value : []);
        const orderedWorld = {
            活跃NPC列表: 取数组(world?.活跃NPC列表).map((npc: any, idx: number) => ({
                索引: idx,
                npcId: 取文本(npc?.npcId),
                姓名: 取文本(npc?.姓名),
                所属势力: 取文本(npc?.所属势力),
                当前位置: 取文本(npc?.当前位置),
                位置路径: 取文本(npc?.位置路径),
                当前状态: 取文本(npc?.当前状态),
                当前行动: 取文本(npc?.当前行动),
                行动开始时间: 取文本(npc?.行动开始时间),
                行动结束时间: 取文本(npc?.行动结束时间),
                settlement: npc?.settlement && typeof npc.settlement === 'object' ? npc.settlement : undefined
            })),
            待执行事件: 取数组(world?.待执行事件).map((event: any, idx: number) => ({
                索引: idx,
                事件名: 取文本(event?.事件名),
                类型: 取文本(event?.类型),
                事件说明: 取文本(event?.事件说明),
                计划执行时间: 取文本(event?.计划执行时间),
                最早执行时间: 取文本(event?.最早执行时间),
                最晚执行时间: 取文本(event?.最晚执行时间),
                前置条件: 取数组(event?.前置条件),
                触发条件: 取数组(event?.触发条件),
                阻断条件: 取数组(event?.阻断条件),
                执行后影响: 取数组(event?.执行后影响),
                错过后影响: 取数组(event?.错过后影响),
                关联人物: 取数组(event?.关联人物),
                关联势力: 取数组(event?.关联势力),
                关联地点: 取数组(event?.关联地点),
                关联分解组: 取数组(event?.关联分解组),
                关联分歧线: 取数组(event?.关联分歧线),
                当前状态: 取文本(event?.当前状态),
                主角参与度: typeof event?.主角参与度 === 'number' && Number.isFinite(event.主角参与度) ? Math.max(0, Math.min(1, event.主角参与度)) : 0,
                触发距离: 取文本(event?.触发距离) || (typeof event?.主角参与度 === 'number' && Number.isFinite(event.主角参与度) ? (event.主角参与度 <= 0.2 ? '远处' : event.主角参与度 <= 0.5 ? '附近' : '当场') : '远处')
            })),
            进行中事件: 取数组(world?.进行中事件).map((event: any, idx: number) => ({
                索引: idx,
                事件名: 取文本(event?.事件名),
                类型: 取文本(event?.类型),
                事件说明: 取文本(event?.事件说明),
                开始时间: 取文本(event?.开始时间),
                预计结束时间: 取文本(event?.预计结束时间),
                当前进展: 取文本(event?.当前进展),
                已产生影响: 取数组(event?.已产生影响),
                关联人物: 取数组(event?.关联人物),
                关联势力: 取数组(event?.关联势力),
                关联地点: 取数组(event?.关联地点),
                关联分解组: 取数组(event?.关联分解组),
                关联分歧线: 取数组(event?.关联分歧线),
                主角参与度: typeof event?.主角参与度 === 'number' && Number.isFinite(event.主角参与度) ? Math.max(0, Math.min(1, event.主角参与度)) : 0,
                触发距离: 取文本(event?.触发距离) || (typeof event?.主角参与度 === 'number' && Number.isFinite(event.主角参与度) ? (event.主角参与度 <= 0.2 ? '远处' : event.主角参与度 <= 0.5 ? '附近' : '当场') : '远处')
            })),
            已结算事件: 取数组(world?.已结算事件).map((event: any, idx: number) => ({
                索引: idx,
                事件名: 取文本(event?.事件名),
                类型: 取文本(event?.类型),
                事件说明: 取文本(event?.事件说明),
                结算时间: 取文本(event?.结算时间),
                事件结果: 取数组(event?.事件结果),
                长期影响: 取数组(event?.长期影响),
                是否进入史册: typeof event?.是否进入史册 === 'boolean' ? event.是否进入史册 : false,
                关联人物: 取数组(event?.关联人物),
                关联势力: 取数组(event?.关联势力),
                关联地点: 取数组(event?.关联地点),
                关联分解组: 取数组(event?.关联分解组),
                关联分歧线: 取数组(event?.关联分歧线),
                主角参与度: typeof event?.主角参与度 === 'number' && Number.isFinite(event.主角参与度) ? Math.max(0, Math.min(1, event.主角参与度)) : undefined
            })),
            世界镜头规划: 取数组(world?.世界镜头规划).map((item: any, idx: number) => ({
                索引: idx,
                镜头标题: 取文本(item?.镜头标题),
                镜头内容: 取文本(item?.镜头内容),
                触发时间: 取文本(item?.触发时间),
                触发条件: 取数组(item?.触发条件),
                关联人物: 取数组(item?.关联人物),
                关联地点: 取数组(item?.关联地点),
                关联分解组: 取数组(item?.关联分解组),
                关联分歧线: 取数组(item?.关联分歧线),
                沉淀内容: 取数组(item?.沉淀内容),
                当前状态: 取文本(item?.当前状态),
                主角参与度: typeof item?.主角参与度 === 'number' && Number.isFinite(item.主角参与度) ? Math.max(0, Math.min(1, item.主角参与度)) : undefined,
                触发距离: 取文本(item?.触发距离) || undefined
            })),
            江湖史册: 取数组(world?.江湖史册).map((event: any, idx: number) => ({
                索引: idx,
                标题: 取文本(event?.标题),
                归档时间: 取文本(event?.归档时间),
                归档内容: 取数组(event?.归档内容),
                长期影响: 取数组(event?.长期影响),
                关联人物: 取数组(event?.关联人物),
                关联势力: 取数组(event?.关联势力),
                关联地点: 取数组(event?.关联地点),
                关联分歧线: 取数组(event?.关联分歧线)
            }))
        };

        return 包装树状上下文('世界', 裁剪修炼体系上下文数据(orderedWorld, normalizedGameConfig));
    };
    const 构建世界事件分档上下文 = (payload: any): string => {
        const world = 规范化世界状态(payload?.世界);
        const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
        const 取数组 = (value: any) => (Array.isArray(value) ? value : []);
        const 取参与度 = (value: any): number => {
            const n = Number(value);
            return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
        };
        const 事件列表 = [
            ...取数组(world?.待执行事件).map((e: any) => ({
                名: 取文本(e?.事件名),
                说明: 取文本(e?.事件说明),
                参与度: 取参与度(e?.主角参与度),
                状态: '待执行'
            })),
            ...取数组(world?.进行中事件).map((e: any) => ({
                名: 取文本(e?.事件名),
                说明: 取文本(e?.当前进展) || 取文本(e?.事件说明),
                参与度: 取参与度(e?.主角参与度),
                状态: '进行中'
            }))
        ];
        if (事件列表.length === 0) return '';
        const 远处 = 事件列表.filter(e => e.参与度 <= 0.2);
        const 附近 = 事件列表.filter(e => e.参与度 > 0.2 && e.参与度 <= 0.5);
        const 当场 = 事件列表.filter(e => e.参与度 > 0.5);
        const 片段: string[] = [];
        if (远处.length > 0) {
            片段.push('【远处传闻】（主角只能通过听说/公告/他人转述获知，不得写成亲眼看见或恰好路过现场）\n'
                + 远处.map(e => `- ${e.名}（${e.状态}）：${e.说明}`).join('\n'));
        }
        if (附近.length > 0) {
            片段.push('【附近动静】（主角可能路过遇见，不强制）\n'
                + 附近.map(e => `- ${e.名}（${e.状态}）：${e.说明}`).join('\n'));
        }
        if (当场.length > 0) {
            片段.push('【当前事件】（主角在场或直接相关）\n'
                + 当场.map(e => `- ${e.名}（${e.状态}）：${e.说明}`).join('\n'));
        }
        return 片段.length > 0 ? `【世界事件分档】\n${片段.join('\n\n')}` : '';
    };
    const 获取当前活跃事件名 = (情节事件记录: string[]): string | null => {
        if (!Array.isArray(情节事件记录)) return null;
        for (let i = 情节事件记录.length - 1; i >= 0; i--) {
            const entry = 情节事件记录[i];
            if (typeof entry !== 'string') continue;
            const im = entry.match(/介入[：:]\s*(.+)/);
            if (!im) continue;
            const 事件名 = im[1].trim();
            const later = 情节事件记录.slice(i + 1);
            const hasExit = later.some(e => typeof e === 'string' && (e.includes(`退出：${事件名}`) || e.includes(`结束：${事件名}`)));
            if (!hasExit) return 事件名;
        }
        return null;
    };
    const 构建叙事状态文本 = (payload: any): string => {
        const config = payload?.叙事平静值配置 as 叙事平静值配置结构 | undefined;
        if (!config?.启用) return '';
        const ns = payload?.叙事平静值 as 叙事状态结构 | undefined;
        const 计数 = ns?.平静计数 ?? 0;
        if (计数 < (config.最低触发阈值 ?? 12)) return '';
        const 活跃事件 = 获取当前活跃事件名(ns?.情节事件记录 || []);
        const text = 计算当前阈值文本(计数, config);
        const parts: string[] = [];
        if (活跃事件) parts.push(`当前：${活跃事件}（仍在进行）`);
        if (text) parts.push(text);
        if (计数 >= 计算远处联动阈值(config)) {
            const world = 规范化世界状态(payload?.世界);
            const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
            const 取数组 = (value: any) => (Array.isArray(value) ? value : []);
            const 远处线索 = [
                ...取数组(world?.待执行事件).filter((e: any) => (Number(e?.主角参与度) || 0) <= 0.2),
                ...取数组(world?.进行中事件).filter((e: any) => (Number(e?.主角参与度) || 0) <= 0.2)
            ].slice(0, 2);
            if (远处线索.length > 0) {
                parts.push('远处动向：' + 远处线索.map((e: any) => `${取文本(e?.事件名)}（${取文本(e?.当前进展) || 取文本(e?.事件说明)}）`).join('；'));
            }
        }
        return parts.join('\n');
    };
    const 构建叙事平静值标签协议 = (): string => [
        '<叙事平静值标签协议>',
        '- 当前已启用叙事平静值系统；本回合允许输出 `<情节事件>` 顶层标签，用于标记正文节奏，不写给玩家选择或后续建议。',
        '- `<情节事件>` 不受"最多 1 次"限制：一个回合中可多次出现；每条只写一个标签动作（介入/退出/结束/延续）。',
        '- 格式：`<情节事件>介入：事件名</情节事件>` / `<情节事件>退出：事件名</情节事件>` / `<情节事件>结束：事件名</情节事件>` / `<情节事件>延续：事件名</情节事件>`。',
        '- "介入"：新的因果链进入叙事；"延续"：同一事件连续进行且无新因果分支；"退出"：主角明确放弃或脱离该事件但事件本身未结束；"结束"：事件本身终结或解决。',
        '- 标签放在 `<正文>` 之后、`<短期记忆>` 之前；同一场面连续进行时，每回合输出相同的「延续：事件名」。',
        '- 退出不等于普通场景切换。短暂离开后仍会回来继续同一事件，应使用「延续」而非「退出→介入」。',
        '- 每回合结束前评估当前叙事节奏，至少输出一个 `<情节事件>` 标签；连续无标签会被系统判定为平淡。',
        '</叙事平静值标签协议>'
    ].join('\n');
    const 构建战斗状态文本 = (payload: any) => {
        const battle = 规范化战斗状态(payload?.战斗);
        const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
        const 取数组 = (value: any) => (Array.isArray(value) ? value : []);
        const 取数值 = (value: any, fallback: number = 0) => (
            typeof value === 'number' && Number.isFinite(value) ? value : fallback
        );
        const enemyRawList = Array.isArray(battle?.敌方) ? battle.敌方 : [];
        const orderedEnemy = enemyRawList.map((enemyRaw: any, index: number) => ({
            索引: index,
            名字: 取文本(enemyRaw?.名字),
            境界: 取文本(enemyRaw?.境界),
            简介: 取文本(enemyRaw?.简介),
            技能: 取数组(enemyRaw?.技能),
            战斗力: 取数值(enemyRaw?.战斗力),
            防御力: 取数值(enemyRaw?.防御力),
            当前血量: 取数值(enemyRaw?.当前血量),
            最大血量: 取数值(enemyRaw?.最大血量),
            当前精力: 取数值(enemyRaw?.当前精力),
            最大精力: 取数值(enemyRaw?.最大精力)
        }));
        const orderedBattle = {
            是否战斗中: battle?.是否战斗中 === true,
            敌方: orderedEnemy
        };
        return 包装树状上下文('战斗', orderedBattle);
    };
    const 构建门派状态文本 = (payload: any) => {
        const sect = payload?.玩家门派 && typeof payload.玩家门派 === 'object' ? payload.玩家门派 : {};
        const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
        const 取数组 = (value: any) => (Array.isArray(value) ? value : []);
        const 取数值 = (value: any, fallback: number = 0) => (
            typeof value === 'number' && Number.isFinite(value) ? value : fallback
        );
        const 任务列表 = 取数组(sect?.任务列表).map((task: any) => ({
            id: 取文本(task?.id),
            标题: 取文本(task?.标题),
            描述: 取文本(task?.描述),
            类型: 取文本(task?.类型),
            难度: 取数值(task?.难度),
            发布日期: 取文本(task?.发布日期),
            截止日期: 取文本(task?.截止日期),
            刷新日期: 取文本(task?.刷新日期),
            奖励贡献: 取数值(task?.奖励贡献),
            奖励资金: 取数值(task?.奖励资金),
            奖励物品: 取数组(task?.奖励物品),
            当前状态: 取文本(task?.当前状态)
        }));
        const 兑换列表 = 取数组(sect?.兑换列表).map((item: any) => ({
            id: 取文本(item?.id),
            物品名称: 取文本(item?.物品名称),
            类型: 取文本(item?.类型),
            兑换价格: 取数值(item?.兑换价格),
            库存: 取数值(item?.库存),
            要求职位: 取文本(item?.要求职位)
        }));
        // 藏经阁必须进上下文：模型看不到典籍就会把秘籍写进聚宝阁，导致藏经阁空着、聚宝阁出现无属性卡片。
        const 藏经阁列表 = 取数组(sect?.藏经阁列表 || sect?.能力库 || sect?.技能库).map((book: any) => ({
            id: 取文本(book?.id),
            名称: 取文本(book?.名称),
            类型: 取文本(book?.类型),
            品阶: 取文本(book?.品阶),
            要求职位: 取文本(book?.要求职位),
            要求累计贡献: 取数值(book?.要求累计贡献)
        }));
        const 重要成员 = 取数组(sect?.重要成员).map((member: any) => ({
            id: 取文本(member?.id),
            姓名: 取文本(member?.姓名),
            性别: 取文本(member?.性别),
            年龄: 取数值(member?.年龄),
            境界: 取文本(member?.境界),
            身份: 取文本(member?.身份),
            简介: 取文本(member?.简介)
        }));
        const orderedSect = {
            ID: 取文本(sect?.ID),
            名称: 取文本(sect?.名称),
            简介: 取文本(sect?.简介),
            门规: 取数组(sect?.门规),
            门派资金: 取数值(sect?.门派资金),
            门派物资: 取数值(sect?.门派物资),
            建设度: 取数值(sect?.建设度),
            玩家职位: 取文本(sect?.玩家职位),
            玩家贡献: 取数值(sect?.玩家贡献),
            累计贡献: 取数值(sect?.累计贡献),
            任务列表,
            兑换列表,
            藏经阁列表,
            重要成员
        };
        return 包装树状上下文('玩家门派', 裁剪修炼体系上下文数据(orderedSect, normalizedGameConfig));
    };
    const 构建任务列表文本 = (payload: any) => {
        const tasks = Array.isArray(payload?.任务列表) ? payload.任务列表 : [];
        const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
        const 取数组 = (value: any) => (Array.isArray(value) ? value : []);
        const 取数值 = (value: any, fallback: number = 0) => (
            typeof value === 'number' && Number.isFinite(value) ? value : fallback
        );
        const 取布尔 = (value: any) => (typeof value === 'boolean' ? value : false);
        const orderedTasks = tasks.map((task: any) => ({
            标题: 取文本(task?.标题),
            描述: 取文本(task?.描述),
            类型: 取文本(task?.类型),
            发布人: 取文本(task?.发布人),
            发布地点: 取文本(task?.发布地点),
            推荐境界: 取文本(task?.推荐境界),
            截止时间: 取文本(task?.截止时间),
            当前状态: 取文本(task?.当前状态),
            目标列表: 取数组(task?.目标列表).map((goal: any) => ({
                描述: 取文本(goal?.描述),
                当前进度: 取数值(goal?.当前进度),
                总需进度: 取数值(goal?.总需进度),
                完成状态: 取布尔(goal?.完成状态)
            })),
            奖励描述: 取数组(task?.奖励描述),
            剧情暗线: 取文本(task?.剧情暗线)
        }));
        return 包装树状上下文('任务列表', 裁剪修炼体系上下文数据(orderedTasks, normalizedGameConfig));
    };
    const 构建约定列表文本 = (payload: any) => {
        const agreements = Array.isArray(payload?.约定列表) ? payload.约定列表 : [];
        const 取文本 = (value: any) => (typeof value === 'string' ? value : '');
        const 取数值 = (value: any, fallback: number = 0) => (
            typeof value === 'number' && Number.isFinite(value) ? value : fallback
        );
        const orderedAgreements = agreements.map((item: any) => ({
            对象: 取文本(item?.对象),
            头衔: 取文本(item?.头衔),
            性质: 取文本(item?.性质),
            标题: 取文本(item?.标题),
            誓言内容: 取文本(item?.誓言内容),
            约定地点: 取文本(item?.约定地点),
            约定时间: 取文本(item?.约定时间),
            有效时段: 取数值(item?.有效时段),
            当前状态: 取文本(item?.当前状态),
            履行后果: 取文本(item?.履行后果),
            违约后果: 取文本(item?.违约后果),
            背景故事: 取文本(item?.背景故事)
        }));
        return 包装树状上下文('约定列表', orderedAgreements);
    };
    const 构建地图建筑状态文本 = (payload: any, socialList?: any[]) => {
        const source = payload || {};
        const env = 规范化环境信息(source?.环境);
        const layers = Array.isArray(source?.世界?.地图层级)
            ? source.世界.地图层级.filter(是否有效地图层级节点)
            : [];
        // 老版本只给扁平层级链，AI 看不到分支与势力，剧情自然和地图脱节。
        // 现在给完整父子树 + 当前位置链 + 人物落点，让正文/规划引用真实存在的地点。
        const 地图上下文 = 构建地图上下文提示词(
            { ...(source?.世界 || {}), 地图层级: layers } as any,
            env,
            socialList || source?.社交,
            { 最大节点数: 48, 描述截断: 24, 最大人物数: 24 }
        );
        return [
            '【地图与空间锚点（新层级系统）】',
            `地图节点总数: ${layers.length}`,
            地图上下文,
        ].join('\n');
    };
    const 构建剧情安排 = (payload: any) => {
        const normalizedStory = 规范化剧情状态(payload?.剧情);
        const fandomEnabled = payload?.开局配置?.同人融合?.enabled === true && payload?.开局配置?.同人融合?.启用附加小说 === true;
        const normalizedStoryPlan = fandomEnabled
            ? 规范化同人剧情规划状态(payload?.同人剧情规划)
            : 规范化剧情规划状态(payload?.剧情规划);
        const chapter = normalizedStory?.当前章节;

        const orderedStory = {
            当前章节: {
                标题: chapter?.标题 ?? '',
                当前分解组: chapter?.当前分解组 ?? 1,
                原著章节标题: chapter?.原著章节标题 ?? '',
                原著推进状态: chapter?.原著推进状态 ?? '未开始',
                原著换章条件: Array.isArray(chapter?.原著换章条件) ? chapter.原著换章条件 : [],
                原著切换说明: Array.isArray(chapter?.原著切换说明) ? chapter.原著切换说明 : [],
                已完成摘要: Array.isArray(chapter?.已完成摘要) ? chapter.已完成摘要 : [],
                当前待解问题: Array.isArray(chapter?.当前待解问题) ? chapter.当前待解问题 : [],
                切章后沉淀要点: Array.isArray(chapter?.切章后沉淀要点) ? chapter.切章后沉淀要点 : []
            },
            下一章预告: {
                标题: normalizedStory?.下一章预告?.标题 ?? '',
                大纲: Array.isArray(normalizedStory?.下一章预告?.大纲) ? normalizedStory.下一章预告.大纲 : [],
                进入条件: Array.isArray(normalizedStory?.下一章预告?.进入条件) ? normalizedStory.下一章预告.进入条件 : [],
                风险提示: Array.isArray(normalizedStory?.下一章预告?.风险提示) ? normalizedStory.下一章预告.风险提示 : []
            },
            历史卷宗: Array.isArray(normalizedStory?.历史卷宗)
                ? normalizedStory.历史卷宗.map((item: any, idx: number) => ({
                    索引: idx,
                    标题: item?.标题 ?? '',
                    所属章节范围: item?.所属章节范围 ?? '',
                    所属分解组: item?.所属分解组 ?? 1,
                    章节总结: Array.isArray(item?.章节总结) ? item.章节总结 : [],
                    延续事项: Array.isArray(item?.延续事项) ? item.延续事项 : [],
                    分歧线变化: Array.isArray(item?.分歧线变化) ? item.分歧线变化 : [],
                    记录时间: item?.记录时间 ?? ''
                }))
                : [],
            当前规划: normalizedStoryPlan
                ? (
                    fandomEnabled
                        ? {
                            当前对齐信息: (normalizedStoryPlan as any).当前对齐信息 ?? {},
                            当前章目标: Array.isArray((normalizedStoryPlan as any).当前章目标) ? (normalizedStoryPlan as any).当前章目标 : [],
                            当前章任务: Array.isArray((normalizedStoryPlan as any).当前章任务) ? (normalizedStoryPlan as any).当前章任务.map((item: any, idx: number) => ({
                                索引: idx,
                                标题: item?.标题 ?? '',
                                任务说明: item?.任务说明 ?? '',
                                关联分解组: Array.isArray(item?.关联分解组) ? item.关联分解组 : [],
                                关联原著事件: Array.isArray(item?.关联原著事件) ? item.关联原著事件 : [],
                                保持不变的原著基线: Array.isArray(item?.保持不变的原著基线) ? item.保持不变的原著基线 : [],
                                当前偏转点: Array.isArray(item?.当前偏转点) ? item.当前偏转点 : [],
                                计划执行时间: item?.计划执行时间 ?? '',
                                最早执行时间: item?.最早执行时间 ?? '',
                                最晚执行时间: item?.最晚执行时间 ?? '',
                                前置条件: Array.isArray(item?.前置条件) ? item.前置条件 : [],
                                触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                                阻断条件: Array.isArray(item?.阻断条件) ? item.阻断条件 : [],
                                执行动作: Array.isArray(item?.执行动作) ? item.执行动作 : [],
                                完成判定: Array.isArray(item?.完成判定) ? item.完成判定 : [],
                                偏转后果: Array.isArray(item?.偏转后果) ? item.偏转后果 : [],
                                未偏转后果: Array.isArray(item?.未偏转后果) ? item.未偏转后果 : [],
                                完成后沉淀: Array.isArray(item?.完成后沉淀) ? item.完成后沉淀 : [],
                                当前状态: item?.当前状态 ?? ''
                            })) : [],
                            分歧线: Array.isArray((normalizedStoryPlan as any).分歧线) ? (normalizedStoryPlan as any).分歧线.map((item: any, idx: number) => ({
                                索引: idx,
                                分歧线名: item?.分歧线名 ?? '',
                                起点事件: item?.起点事件 ?? '',
                                关联分解组: Array.isArray(item?.关联分解组) ? item.关联分解组 : [],
                                偏转原因: Array.isArray(item?.偏转原因) ? item.偏转原因 : [],
                                与原著不同之处: Array.isArray(item?.与原著不同之处) ? item.与原著不同之处 : [],
                                当前阶段: item?.当前阶段 ?? '',
                                影响范围: Array.isArray(item?.影响范围) ? item.影响范围 : [],
                                下一步扩大条件: Array.isArray(item?.下一步扩大条件) ? item.下一步扩大条件 : [],
                                回收条件: Array.isArray(item?.回收条件) ? item.回收条件 : [],
                                当前状态: item?.当前状态 ?? ''
                            })) : [],
                            待触发事件: Array.isArray((normalizedStoryPlan as any).待触发事件) ? (normalizedStoryPlan as any).待触发事件.map((item: any, idx: number) => ({
                                索引: idx,
                                事件名: item?.事件名 ?? '',
                                事件说明: item?.事件说明 ?? '',
                                关联分解组: Array.isArray(item?.关联分解组) ? item.关联分解组 : [],
                                关联原著事件: Array.isArray(item?.关联原著事件) ? item.关联原著事件 : [],
                                计划触发时间: item?.计划触发时间 ?? '',
                                最早触发时间: item?.最早触发时间 ?? '',
                                最晚触发时间: item?.最晚触发时间 ?? '',
                                前置条件: Array.isArray(item?.前置条件) ? item.前置条件 : [],
                                触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                                阻断条件: Array.isArray(item?.阻断条件) ? item.阻断条件 : [],
                                触发后影响: Array.isArray(item?.触发后影响) ? item.触发后影响 : [],
                                错过后影响: Array.isArray(item?.错过后影响) ? item.错过后影响 : [],
                                若偏转则转入哪条分歧线: Array.isArray(item?.若偏转则转入哪条分歧线) ? item.若偏转则转入哪条分歧线 : [],
                                当前状态: item?.当前状态 ?? ''
                            })) : [],
                            镜头规划: Array.isArray((normalizedStoryPlan as any).镜头规划) ? (normalizedStoryPlan as any).镜头规划.map((item: any, idx: number) => ({
                                索引: idx,
                                镜头标题: item?.镜头标题 ?? '',
                                关联分解组: Array.isArray(item?.关联分解组) ? item.关联分解组 : [],
                                镜头内容: item?.镜头内容 ?? '',
                                触发时间: item?.触发时间 ?? '',
                                触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                                关联人物: Array.isArray(item?.关联人物) ? item.关联人物 : [],
                                关联地点: Array.isArray(item?.关联地点) ? item.关联地点 : [],
                                关联分歧线: Array.isArray(item?.关联分歧线) ? item.关联分歧线 : [],
                                作用: Array.isArray(item?.作用) ? item.作用 : [],
                                当前状态: item?.当前状态 ?? ''
                            })) : [],
                            换组规则: (normalizedStoryPlan as any).换组规则 ?? {}
                        }
                        : {
                            当前章目标: Array.isArray((normalizedStoryPlan as any).当前章目标) ? (normalizedStoryPlan as any).当前章目标 : [],
                            当前章任务: Array.isArray((normalizedStoryPlan as any).当前章任务) ? (normalizedStoryPlan as any).当前章任务.map((item: any, idx: number) => ({
                                索引: idx,
                                标题: item?.标题 ?? '',
                                任务说明: item?.任务说明 ?? '',
                                计划执行时间: item?.计划执行时间 ?? '',
                                前置条件: Array.isArray(item?.前置条件) ? item.前置条件 : [],
                                触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                                当前状态: item?.当前状态 ?? ''
                            })) : [],
                            跨章延续事项: Array.isArray((normalizedStoryPlan as any).跨章延续事项) ? (normalizedStoryPlan as any).跨章延续事项.map((item: any, idx: number) => ({
                                索引: idx,
                                标题: item?.标题 ?? '',
                                当前状态: Array.isArray(item?.当前状态) ? item.当前状态 : [],
                                延续到何时: item?.延续到何时 ?? '',
                                后续接续条件: Array.isArray(item?.后续接续条件) ? item.后续接续条件 : []
                            })) : [],
                            待触发事件: Array.isArray((normalizedStoryPlan as any).待触发事件) ? (normalizedStoryPlan as any).待触发事件.map((item: any, idx: number) => ({
                                索引: idx,
                                事件名: item?.事件名 ?? '',
                                事件说明: item?.事件说明 ?? '',
                                计划触发时间: item?.计划触发时间 ?? '',
                                前置条件: Array.isArray(item?.前置条件) ? item.前置条件 : [],
                                触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                                当前状态: item?.当前状态 ?? ''
                            })) : [],
                            镜头规划: Array.isArray((normalizedStoryPlan as any).镜头规划) ? (normalizedStoryPlan as any).镜头规划.map((item: any, idx: number) => ({
                                索引: idx,
                                镜头标题: item?.镜头标题 ?? '',
                                镜头内容: item?.镜头内容 ?? '',
                                触发时间: item?.触发时间 ?? '',
                                关联任务: Array.isArray(item?.关联任务) ? item.关联任务 : [],
                                当前状态: item?.当前状态 ?? ''
                            })) : [],
                            换章规则: (normalizedStoryPlan as any).换章规则 ?? {}
                        }
                )
                : {}
        };

        return 包装树状上下文('剧情安排', orderedStory);
    };
    const 构建女主剧情规划文本 = (payload: any) => {
        const fandomEnabled = payload?.开局配置?.同人融合?.enabled === true && payload?.开局配置?.同人融合?.启用附加小说 === true;
        const normalizedPlan = fandomEnabled
            ? 规范化同人女主剧情规划状态(payload?.同人女主剧情规划)
            : 规范化女主剧情规划状态(payload?.女主剧情规划);
        if (!normalizedPlan) {
            return '【女主剧情规划】\n无';
        }
        const orderedPlan = fandomEnabled
            ? {
                阶段推进: Array.isArray((normalizedPlan as any).阶段推进) ? (normalizedPlan as any).阶段推进.map((item: any, idx: number) => ({
                    索引: idx,
                    阶段名: item?.阶段名 ?? '',
                    关联分解组: Array.isArray(item?.关联分解组) ? item.关联分解组 : [],
                    主推女主: Array.isArray(item?.主推女主) ? item.主推女主 : [],
                    次推女主: Array.isArray(item?.次推女主) ? item.次推女主 : [],
                    关联分歧线: Array.isArray(item?.关联分歧线) ? item.关联分歧线 : [],
                    阶段目标: Array.isArray(item?.阶段目标) ? item.阶段目标 : [],
                    禁止越级对象: Array.isArray(item?.禁止越级对象) ? item.禁止越级对象 : [],
                    完成判定: Array.isArray(item?.完成判定) ? item.完成判定 : [],
                    切换条件: Array.isArray(item?.切换条件) ? item.切换条件 : []
                })) : [],
                女主条目: Array.isArray((normalizedPlan as any).女主条目) ? (normalizedPlan as any).女主条目.map((item: any, idx: number) => ({
                    索引: idx,
                    女主姓名: item?.女主姓名 ?? '',
                    类型: item?.类型 ?? '',
                    关联分解组: Array.isArray(item?.关联分解组) ? item.关联分解组 : [],
                    关联原著关系线: Array.isArray(item?.关联原著关系线) ? item.关联原著关系线 : [],
                    保持不变的原著基线: Array.isArray(item?.保持不变的原著基线) ? item.保持不变的原著基线 : [],
                    当前偏转点: Array.isArray(item?.当前偏转点) ? item.当前偏转点 : [],
                    所属分歧线: Array.isArray(item?.所属分歧线) ? item.所属分歧线 : [],
                    当前关系状态: item?.当前关系状态 ?? '',
                    当前阶段: item?.当前阶段 ?? '',
                    已成立事实: Array.isArray(item?.已成立事实) ? item.已成立事实 : [],
                    阶段目标: Array.isArray(item?.阶段目标) ? item.阶段目标 : [],
                    推进方式: Array.isArray(item?.推进方式) ? item.推进方式 : [],
                    阻断因素: Array.isArray(item?.阻断因素) ? item.阻断因素 : [],
                    允许突破条件: Array.isArray(item?.允许突破条件) ? item.允许突破条件 : [],
                    失败后回退: Array.isArray(item?.失败后回退) ? item.失败后回退 : []
                })) : [],
                女主互动事件: Array.isArray((normalizedPlan as any).女主互动事件) ? (normalizedPlan as any).女主互动事件.map((item: any, idx: number) => ({
                    索引: idx,
                    女主姓名: item?.女主姓名 ?? '',
                    事件名: item?.事件名 ?? '',
                    事件说明: item?.事件说明 ?? '',
                    关联分解组: Array.isArray(item?.关联分解组) ? item.关联分解组 : [],
                    关联原著事件: Array.isArray(item?.关联原著事件) ? item.关联原著事件 : [],
                    关联分歧线: Array.isArray(item?.关联分歧线) ? item.关联分歧线 : [],
                    计划触发时间: item?.计划触发时间 ?? '',
                    最早触发时间: item?.最早触发时间 ?? '',
                    最晚触发时间: item?.最晚触发时间 ?? '',
                    前置条件: Array.isArray(item?.前置条件) ? item.前置条件 : [],
                    触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                    阻断条件: Array.isArray(item?.阻断条件) ? item.阻断条件 : [],
                    成功结果: Array.isArray(item?.成功结果) ? item.成功结果 : [],
                    失败结果: Array.isArray(item?.失败结果) ? item.失败结果 : [],
                    与主剧情联动: Array.isArray(item?.与主剧情联动) ? item.与主剧情联动 : [],
                    当前状态: item?.当前状态 ?? ''
                })) : [],
                女主镜头规划: Array.isArray((normalizedPlan as any).女主镜头规划) ? (normalizedPlan as any).女主镜头规划.map((item: any, idx: number) => ({
                    索引: idx,
                    女主姓名: item?.女主姓名 ?? '',
                    关联分解组: Array.isArray(item?.关联分解组) ? item.关联分解组 : [],
                    镜头标题: item?.镜头标题 ?? '',
                    镜头内容: item?.镜头内容 ?? '',
                    触发时间: item?.触发时间 ?? '',
                    触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                    关联事件: Array.isArray(item?.关联事件) ? item.关联事件 : [],
                    关联分歧线: Array.isArray(item?.关联分歧线) ? item.关联分歧线 : [],
                    沉淀内容: Array.isArray(item?.沉淀内容) ? item.沉淀内容 : [],
                    当前状态: item?.当前状态 ?? ''
                })) : []
            }
            : {
                阶段推进: Array.isArray((normalizedPlan as any).阶段推进) ? (normalizedPlan as any).阶段推进.map((item: any, idx: number) => ({
                    索引: idx,
                    阶段名: item?.阶段名 ?? '',
                    主推女主: Array.isArray(item?.主推女主) ? item.主推女主 : [],
                    次推女主: Array.isArray(item?.次推女主) ? item.次推女主 : [],
                    阶段目标: Array.isArray(item?.阶段目标) ? item.阶段目标 : [],
                    禁止越级对象: Array.isArray(item?.禁止越级对象) ? item.禁止越级对象 : [],
                    关联剧情任务: Array.isArray(item?.关联剧情任务) ? item.关联剧情任务 : [],
                    阶段完成判定: Array.isArray(item?.阶段完成判定) ? item.阶段完成判定 : [],
                    切换条件: Array.isArray(item?.切换条件) ? item.切换条件 : []
                })) : [],
                女主条目: Array.isArray((normalizedPlan as any).女主条目) ? (normalizedPlan as any).女主条目.map((item: any, idx: number) => ({
                    索引: idx,
                    女主姓名: item?.女主姓名 ?? '',
                    类型: item?.类型 ?? '',
                    当前关系状态: item?.当前关系状态 ?? '',
                    当前阶段: item?.当前阶段 ?? '',
                    已成立事实: Array.isArray(item?.已成立事实) ? item.已成立事实 : [],
                    阶段目标: Array.isArray(item?.阶段目标) ? item.阶段目标 : [],
                    推进方式: Array.isArray(item?.推进方式) ? item.推进方式 : [],
                    阻断因素: Array.isArray(item?.阻断因素) ? item.阻断因素 : [],
                    允许突破条件: Array.isArray(item?.允许突破条件) ? item.允许突破条件 : [],
                    失败后回退: Array.isArray(item?.失败后回退) ? item.失败后回退 : []
                })) : [],
                女主互动事件: Array.isArray((normalizedPlan as any).女主互动事件) ? (normalizedPlan as any).女主互动事件.map((item: any, idx: number) => ({
                    索引: idx,
                    女主姓名: item?.女主姓名 ?? '',
                    事件名: item?.事件名 ?? '',
                    事件说明: item?.事件说明 ?? '',
                    计划触发时间: item?.计划触发时间 ?? '',
                    最早触发时间: item?.最早触发时间 ?? '',
                    最晚触发时间: item?.最晚触发时间 ?? '',
                    前置条件: Array.isArray(item?.前置条件) ? item.前置条件 : [],
                    触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                    阻断条件: Array.isArray(item?.阻断条件) ? item.阻断条件 : [],
                    成功结果: Array.isArray(item?.成功结果) ? item.成功结果 : [],
                    失败结果: Array.isArray(item?.失败结果) ? item.失败结果 : [],
                    关联剧情任务: Array.isArray(item?.关联剧情任务) ? item.关联剧情任务 : [],
                    当前状态: item?.当前状态 ?? ''
                })) : [],
                女主镜头规划: Array.isArray((normalizedPlan as any).女主镜头规划) ? (normalizedPlan as any).女主镜头规划.map((item: any, idx: number) => ({
                    索引: idx,
                    女主姓名: item?.女主姓名 ?? '',
                    镜头标题: item?.镜头标题 ?? '',
                    镜头内容: item?.镜头内容 ?? '',
                    触发时间: item?.触发时间 ?? '',
                    触发条件: Array.isArray(item?.触发条件) ? item.触发条件 : [],
                    关联事件: Array.isArray(item?.关联事件) ? item.关联事件 : [],
                    关联剧情任务: Array.isArray(item?.关联剧情任务) ? item.关联剧情任务 : [],
                    沉淀内容: Array.isArray(item?.沉淀内容) ? item.沉淀内容 : [],
                    当前状态: item?.当前状态 ?? ''
                })) : []
            };

        return 包装树状上下文('女主剧情规划', orderedPlan);
    };

    const perspectivePromptIds = [
        'write_perspective_first',
        'write_perspective_second',
        'write_perspective_third'
    ];
    const normalizedGameConfig = 规范化游戏设置(gameConfig);
    const classic = normalizedGameConfig.启用2_0剧情引擎 === false;
    const 启用修炼体系 = normalizedGameConfig.启用修炼体系 !== false;
    const activeWorldbookScopes: 世界书作用域[] = Array.isArray(options?.世界书作用域) && options.世界书作用域.length > 0
        ? options.世界书作用域
        : 构建主剧情世界书作用域(酒馆预设模式可用(normalizedGameConfig));
    const openingConfig = options?.openingConfig
        || statePayload?.开局配置
        || statePayload?.openingConfig;
    const 构建当前货币系统提示词 = (): string => {
        const currencySystem = (openingConfig as any)?.modeRuntimeProfile?.economy?.currencySystem;
        if (!currencySystem || typeof currencySystem !== 'object') return '';
        return 包装树状上下文('当前货币系统', {
            currencySystem,
            使用规则: [
                'currencySystem 是当前世界的显式货币体系；后续余额、奖励、价格文本应优先使用 units[].name/symbol/aliases 识别。',
                '角色.金钱 继续保留金元宝/银子/铜钱兼容字段；baseAmount 是最小结算单位。',
                '交易计算由程序处理，不要在剧情中手动改汇率或重建 currencySystem。'
            ]
        });
    };
    const { promptPool: effectivePromptPool, selectedCotPromptIds } = 构建运行时提示词池(
        promptPool,
        normalizedGameConfig,
        {
            启用世界演变分流: options?.禁用世界演变分流 === true ? false : worldEvolutionEnabled,
            openingConfig,
            强制剧情COT提示词ID: options?.强制剧情COT提示词ID
        }
    );
    const selectedPerspectiveIdMap: Record<string, string> = {
        第一人称: 'write_perspective_first',
        第二人称: 'write_perspective_second',
        第三人称: 'write_perspective_third'
    };
    const selectedPerspectiveId = selectedPerspectiveIdMap[normalizedGameConfig.叙事人称] || 'write_perspective_second';
    const selectedPerspectivePrompt = effectivePromptPool.find(p => p.id === selectedPerspectiveId);
    const fallbackPerspectivePrompt = effectivePromptPool.find(p => perspectivePromptIds.includes(p.id) && p.启用);

    const playerName = statePayload?.角色?.姓名 || fallbackPlayerName || '未命名';
    const 渲染提示词文本 = (content: string) => {
        const rendered = (content || '').replace(/\$\{playerName\}/g, playerName);
        return normalizedGameConfig.启用防止说话 === false
            ? 剥离NoControl关联提示词(rendered)
            : rendered;
    };
    const 按当前设置过滤提示词 = (content: string): string => 按功能开关过滤提示词内容(content, normalizedGameConfig);
    const 读取主剧情内置槽位覆盖 = (promptId: string, fallbackContent: string): string => {
        switch (promptId) {
            case 'core_world':
                return fallbackContent;
            case 'core_format':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.主剧情输出协议,
                    识别内置默认: classic ? { 内容: 核心_输出格式.内容, 提示词ID: promptId } : undefined,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'core_heroine_plan':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.主剧情女主规划_常规,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'core_heroine_plan_ntl':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.主剧情女主规划_NTL,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'core_heroine_plan_cot':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.主剧情女主规划思考_常规,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'core_heroine_plan_cot_ntl':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.主剧情女主规划思考_NTL,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'core_cot':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.主剧情COT_常规,
                    识别内置默认: classic ? { 内容: 构建主剧情COT内容(), 提示词ID: promptId } : undefined,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'core_cot_heroine_variant':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.主剧情COT_女主规划,
                    识别内置默认: classic ? { 内容: 构建女主主COT内容({ ntl: false }), 提示词ID: promptId } : undefined,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'core_cot_heroine_ntl_variant':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.主剧情COT_NTL女主规划,
                    识别内置默认: classic ? { 内容: 构建女主主COT内容({ ntl: true }), 提示词ID: promptId } : undefined,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'write_style':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.写作文风,
                    识别内置默认: classic ? { 内容: 写作_风格.内容, 提示词ID: promptId } : undefined,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'write_emotion_guard':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.写作避免极端情绪,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            case 'write_no_control':
                return 获取内置提示词槽位内容({
                    entries: builtinPromptEntries,
                    slotId: 世界书本体槽位.写作NoControl,
                    fallback: fallbackContent,
                    variables: { playerName }
                });
            default:
                return fallbackContent;
        }
    };
    const ai角色声明 = 获取内置提示词槽位内容({
        entries: builtinPromptEntries,
        slotId: 世界书本体槽位.主剧情AI角色声明,
        fallback: 构建AI角色声明提示词(playerName, classic),
        识别内置默认: classic ? { 内容: 构建AI角色声明提示词('${playerName}') } : undefined,
        variables: { playerName }
    });
    const 应用写作设置 = (promptId: string, content: string) => {
        if (promptId !== 'write_req') return content;
        // 字数只规定“写多少件事”，不强制机械拆句，也禁止靠形容词或空镜灌水。
        const lengthRule = classic
            ? `<字数>本次<正文>标签内内容必须达到${normalizedGameConfig.字数要求}字以上。</字数>`
            : `<字数>本次<正文>标签内内容必须达到${normalizedGameConfig.字数要求}字以上。字数靠多写实在的行为逻辑（为什么这么做、图什么利/防什么亏）、生活习惯细节、人物心里盘算和有来有往的口语交锋凑够，按同一件事自然成段（1~5句均可），绝不靠拉长书面排比、堆砌形容词副词、无因果摆拍或重复描写环境来凑字数。</字数>`;
        if (/<字数>[\s\S]*?<\/字数>/m.test(content)) {
            return content.replace(/<字数>[\s\S]*?<\/字数>/m, lengthRule);
        }
        if (/- 单条旁白建议.*$/m.test(content)) {
            return content.replace(/- 单条旁白建议.*$/m, lengthRule);
        }
        return `${content.trim()}\n${lengthRule}`;
    };

    const enabledPrompts = effectivePromptPool.filter(p => p.启用);
    const worldPromptSource = enabledPrompts.find(p => p.id === 'core_world');
    const realmPromptSource = enabledPrompts.find(p => p.id === 'core_realm');
    const renderedWorldPromptBase = 渲染提示词文本(worldPromptSource?.内容 || '');
    const worldPromptBase = 按当前设置过滤提示词(renderedWorldPromptBase);
    const realmPromptRaw = 启用修炼体系
        ? 渲染提示词文本(realmPromptSource?.内容 || '')
        : '';
    const realmPrompt = !启用修炼体系 || realmPromptRaw.includes('开局后此处会被完整替换')
        ? ''
        : realmPromptRaw;
    const worldbookNpcContext = 构建NPC上下文(socialData || [], memoryConfig, {
        worldPrompt: worldPromptBase,
        realmPrompt,
        openingConfig,
        cultivationSystemEnabled: 启用修炼体系
    });
    const worldbookInjection = 构建世界书注入文本({
        books: Array.isArray(worldbooks) ? worldbooks : [],
        scopes: activeWorldbookScopes,
        environment: statePayload?.环境,
        world: statePayload?.世界,
        extraTexts: [
            ...(Array.isArray(options?.世界书附加文本) ? options.世界书附加文本 : []),
            worldbookNpcContext.在场数据块,
            worldbookNpcContext.离场数据块
        ],
        gameConfig: normalizedGameConfig
    });
    const worldPrompt = 按当前设置过滤提示词([
        renderedWorldPromptBase,
        worldbookInjection.worldLoreText
    ]
        .filter(Boolean)
        .join('\n\n'));
    const fandomPromptBundle = 构建同人运行时提示词包({
        openingConfig,
        worldPrompt,
        realmPrompt
    });
    const 应用境界区块替换 = (content: string): string => (
        启用修炼体系
            ? 应用境界体系区块替换(content, fandomPromptBundle)
            : content
    );
    const writeReqPrompt = enabledPrompts.find(p => p.id === 'write_req');
    const globalWriteReq = promptPool.find(p => p.id === 'write_req');
    const writeReqContent = writeReqPrompt
        ? 按当前设置过滤提示词(classic && globalWriteReq && !是否内置提示词原文(globalWriteReq, 写作_要求.内容)
            ? 渲染提示词文本(writeReqPrompt.内容)
            : 应用写作设置(writeReqPrompt.id, 渲染提示词文本(writeReqPrompt.内容)))
        : '';
    const 读取运行时提示词内容 = (promptId: string): string => {
        if (主剧情剥离提示词ID.has(promptId)) return '';
        const sourcePrompt = effectivePromptPool.find((item) => item.id === promptId)
            || promptPool.find((item) => item.id === promptId);
        if (!sourcePrompt?.内容) return '';
        return 按当前设置过滤提示词(应用境界区块替换(应用写作设置(
            promptId,
            渲染提示词文本(读取主剧情内置槽位覆盖(promptId, sourcePrompt.内容))
        )));
    };
    const 开局剧情推动协议内容 = options?.注入剧情推动协议 === true
        ? 读取运行时提示词内容('core_story')
        : '';
    const 读取运行时女主协议内容 = (params: { ntl: boolean; thinking: boolean }): { id: string; content: string } => {
        const id = params.thinking
            ? (params.ntl ? 'core_heroine_plan_cot_ntl' : 'core_heroine_plan_cot')
            : (params.ntl ? 'core_heroine_plan_ntl' : 'core_heroine_plan');
        if (主剧情剥离提示词ID.has(id)) {
            return { id, content: '' };
        }
        if (!fandomPromptBundle.enabled) {
            return {
                id,
                content: 读取运行时提示词内容(id)
            };
        }
        const runtimeContent = params.thinking
            ? 构建女主规划专项提示词({ ntl: params.ntl, fandom: true })
            : 构建女主剧情规划协议({ ntl: params.ntl, fandom: true });
        return {
            id,
            content: 应用写作设置(id, 渲染提示词文本(runtimeContent))
        };
    };
    const 开局女主协议提示词 = (() => {
        const 开局女主协议启用 = openingConfig?.启用女主剧情规划 !== undefined
            ? openingConfig.启用女主剧情规划 === true
            : normalizedGameConfig.启用女主剧情规划 === true;
        if (options?.注入女主剧情规划协议 !== true || !开局女主协议启用) {
            return [] as Array<{ id: string; content: string }>;
        }
        const ntlEnabled = normalizedGameConfig.剧情风格 === 'NTL后宫';
        return [
            读取运行时女主协议内容({ ntl: ntlEnabled, thinking: false }),
            读取运行时女主协议内容({ ntl: ntlEnabled, thinking: true })
        ]
            .filter((item) => item.content.trim().length > 0);
    })();
    const difficultyPromptSummary = 按当前设置过滤提示词(
        构建主剧情难度摘要提示词(promptPool)
    );
    const hasNarrativeConstraint = 是否有叙事约束(statePayload?.角色?.天赋列表);
    const cotPromptEntries = enabledPrompts
        .filter(p => selectedCotPromptIds.includes(p.id))
        .map(p => {
            let content = p.内容;
            if (hasNarrativeConstraint && (p.id === 'core_cot' || p.id === 'core_cot_fandom')) {
                const fandom = p.id === 'core_cot_fandom';
                const stored = promptPool.find(item => item.id === p.id);
                const builtinCot = !stored || 是否内置提示词原文(stored, 构建主剧情COT内容({ fandom }));
                if (!classic || (!options?.强制剧情COT提示词ID && builtinCot)) {
                    content = 构建主剧情COT内容({ hasNarrativeConstraint: true, fandom, classic });
                }
            }
            return { id: p.id, content: 应用境界区块替换(应用写作设置(p.id, 渲染提示词文本(读取主剧情内置槽位覆盖(p.id, content)))) };
        });
    const formatPromptEntries = enabledPrompts
        .filter(p => p.id === 'core_format')
        .map(p => {
            const rawContent = (p.id === 'stat_kungfu' && p.内容 === 数值_功法体系.内容)
                ? 构建修炼体系附加块(构建功法体系协议文本(openingConfig))
                : p.内容;
            return { id: p.id, content: 应用境界区块替换(应用写作设置(p.id, 渲染提示词文本(读取主剧情内置槽位覆盖(p.id, rawContent)))) };
        });
    const otherPromptEntries = enabledPrompts
        .filter(p => p.id !== 'core_world'
            && p.id !== 'core_realm'
            && p.id !== 'core_action_options'
            && p.id !== 'core_format'
            && p.id !== 'core_story'
            && p.id !== 'core_heroine_plan'
            && p.id !== 'core_heroine_plan_ntl'
            && p.id !== 'core_heroine_plan_cot'
            && p.id !== 'core_heroine_plan_cot_ntl'
            && !perspectivePromptIds.includes(p.id)
            && p.id !== 'write_req'
            && !selectedCotPromptIds.includes(p.id)
            && p.类型 !== '难度设定')
        .map(p => {
            const rawContent = (p.id === 'stat_kungfu' && p.内容 === 数值_功法体系.内容)
                ? 构建修炼体系附加块(构建功法体系协议文本(openingConfig))
                : p.内容;
            return { id: p.id, content: 应用境界区块替换(应用写作设置(p.id, 渲染提示词文本(读取主剧情内置槽位覆盖(p.id, rawContent)))) };
        });
    // 单独提取“参考文风”(write_style) 内容，供酒馆预设接管模式从世界书中精确剥离；普通模式不受影响。
    const 文风提示词内容 = otherPromptEntries
        .filter(item => item.id === 'write_style')
        .map(item => item.content)
        .filter(Boolean)
        .join('\n\n');
    const actionOptionsPromptContent = options?.禁用行动选项提示词
        ? ''
        : 按当前设置过滤提示词(渲染提示词文本(
            获取行动选项提示词(effectivePromptPool, normalizedGameConfig.启用行动选项)
        ));
    const activePerspectivePromptId = selectedPerspectivePrompt?.id || fallbackPerspectivePrompt?.id || '';
    const activePerspectiveContent = 应用写作设置(
        activePerspectivePromptId,
        渲染提示词文本(selectedPerspectivePrompt?.内容 || fallbackPerspectivePrompt?.内容 || '')
    );
    const difficultyPrompts = difficultyPromptSummary.trim();
    const fandomSummaryPrompt = 按当前设置过滤提示词(fandomPromptBundle.同人设定摘要 || '');
    const genreModePrompt = 按当前设置过滤提示词(构建题材模式提示词(openingConfig));
    const realmTemplatePrompt = 启用修炼体系
        ? 按当前设置过滤提示词(渲染提示词文本([
            核心_境界体系.内容,
            fandomPromptBundle.境界母板补丁
        ].filter(Boolean).join('\n\n')))
        : '';
    const otherPrompts = [
        ...otherPromptEntries.map(item => item.content),
        开局剧情推动协议内容,
        ...开局女主协议提示词.map(item => item.content),
        actionOptionsPromptContent,
        按当前设置过滤提示词(worldbookInjection.systemRuleText),
        (gameConfig as any)?.activeModuleExtraRules || ''
    ]
        .filter(Boolean)
        .join('\n\n');
    const cotPromptRaw = cotPromptEntries.map(item => item.content).filter(Boolean).join('\n\n');
    const cotPromptAfterRealMode = normalizedGameConfig.启用真实世界模式 === true
        ? cotPromptRaw
        : 剥离真实模式专项审计(cotPromptRaw);
    const cotPrompt = cotPromptAfterRealMode.trim();
    const formatPrompt = formatPromptEntries.map(item => item.content).filter(Boolean).join('\n\n');
    const outputProtocolPromptRaw = [
        formatPrompt || 渲染提示词文本(classic && !effectivePromptPool.some(p => p.id === 'core_format')
            ? 构建正文输出格式(true)
            : 获取输出协议提示词(effectivePromptPool)),
        normalizedGameConfig.叙事平静值配置?.启用 === true ? 构建叙事平静值标签协议() : '',
        worldbookInjection.commandRuleText,
        worldbookInjection.outputRuleText
    ]
        .filter(Boolean)
        .join('\n\n');
    const outputProtocolPrompt = (() => {
        const normalizedProtocol = 规范化比较文本(outputProtocolPromptRaw);
        if (!normalizedProtocol) return '';
        const normalizedOtherPrompts = 规范化比较文本(otherPrompts);
        if (!normalizedOtherPrompts) return outputProtocolPromptRaw.trim();
        return normalizedOtherPrompts.includes(normalizedProtocol)
            ? ''
            : outputProtocolPromptRaw.trim();
    })();
    const lengthRequirementPrompt = 构建字数要求提示词(normalizedGameConfig.字数要求, classic);
    const disclaimerRequirementPrompt = normalizedGameConfig.启用免责声明输出
        ? 构建免责声明输出要求提示词()
        : '';
    const 实际发送提示词ID = new Set<string>();
    const 标记提示词发送 = (id: string, content: string) => {
        if (!id) return;
        if (!(content || '').trim()) return;
        实际发送提示词ID.add(id);
    };
    if (worldPromptSource) {
        标记提示词发送(worldPromptSource.id, worldPrompt);
    }
    if (realmPromptSource) {
        标记提示词发送(realmPromptSource.id, realmTemplatePrompt);
    }
    if (writeReqPrompt) {
        标记提示词发送(writeReqPrompt.id, writeReqContent);
    }
    cotPromptEntries.forEach(item => 标记提示词发送(item.id, item.content));
    otherPromptEntries.forEach(item => 标记提示词发送(item.id, item.content));
    标记提示词发送('core_story', 开局剧情推动协议内容);
    开局女主协议提示词.forEach(item => 标记提示词发送(item.id, item.content));
    标记提示词发送('core_action_options', actionOptionsPromptContent);
    标记提示词发送(activePerspectivePromptId, activePerspectiveContent);
    const 原始提示词索引 = new Map(promptPool.map(p => [p.id, p] as const));
    const runtimePromptStates: Record<string, 运行时提示词状态> = {};
    effectivePromptPool.forEach((runtimePrompt) => {
        const rawPrompt = 原始提示词索引.get(runtimePrompt.id);
        const 当前启用 = 实际发送提示词ID.has(runtimePrompt.id);
        const 原始启用 = rawPrompt?.启用 === true;
        runtimePromptStates[runtimePrompt.id] = {
            当前启用,
            原始启用,
            受运行时接管: rawPrompt ? 当前启用 !== 原始启用 : true,
            运行时注入: !rawPrompt
        };
    });
    promptPool.forEach((rawPrompt) => {
        if (runtimePromptStates[rawPrompt.id]) return;
        const 原始启用 = rawPrompt.启用 === true;
        const 当前启用 = 实际发送提示词ID.has(rawPrompt.id);
        runtimePromptStates[rawPrompt.id] = {
            当前启用,
            原始启用,
            受运行时接管: 当前启用 !== 原始启用,
            运行时注入: false
        };
    });
    实际发送提示词ID.forEach((id) => {
        if (runtimePromptStates[id]) return;
        runtimePromptStates[id] = {
            当前启用: true,
            原始启用: false,
            受运行时接管: true,
            运行时注入: true
        };
    });

    const npcContext = 构建NPC上下文(socialData || [], memoryConfig, {
        worldPrompt,
        realmPrompt,
        openingConfig,
        cultivationSystemEnabled: 启用修炼体系
    });
    const contextMapAndBuilding = 构建地图建筑状态文本(statePayload, Array.isArray(socialData) ? socialData : statePayload?.社交);
    const contextCurrencySystem = 构建当前货币系统提示词();
    // 多货币汇率系统：货币参考注入 + 汇率快照
    const 展开货币系统 = 获取展开货币系统(openingConfig?.modeRuntimeProfile);
    const 货币参考注入 = 展开货币系统 ? 构建货币参考注入(展开货币系统) : '';
    const 当前汇率快照 = 展开货币系统?.validatedPolicies
        ? 构建当前地点汇率快照(statePayload?.环境?.具体地点, statePayload?.世界?.地图层级, 展开货币系统.validatedPolicies)
        : '';

    const promptHeader = [
        worldPrompt.trim(),
        contextMapAndBuilding,
        contextCurrencySystem,
        ...(货币参考注入 ? [货币参考注入] : []),
        ...(当前汇率快照 ? [当前汇率快照] : []),
        npcContext.离场数据块,
        构建女性姓名候选提示词({
            usedNames: 收集女性姓名候选已用名({
                ...(statePayload || {}),
                社交: Array.isArray(socialData) ? socialData : statePayload?.社交
            }),
            seed: [
                statePayload?.角色?.姓名,
                statePayload?.环境?.时间,
                statePayload?.环境?.大地点,
                statePayload?.环境?.中地点,
                statePayload?.环境?.小地点,
                statePayload?.环境?.具体地点
            ].filter(Boolean).join('|'),
            count: 100,
            fandomEnabled: openingConfig?.同人融合?.enabled === true
        }),
        构建模板姓名黑名单提示词(),
        fandomSummaryPrompt,
        genreModePrompt,
        realmTemplatePrompt,
        otherPrompts.trim()
    ].filter(Boolean).join('\n\n');

    const longMemory = options?.禁用中期长期记忆
        ? ''
        : `【长期记忆】\n${memoryData.长期记忆.join('\n') || '暂无'}`;
    const midMemory = options?.禁用中期长期记忆
        ? ''
        : `【中期记忆】\n${memoryData.中期记忆.join('\n') || '暂无'}`;
    const contextMemory = options?.禁用中期长期记忆 ? '' : `${longMemory}\n${midMemory}`;
    const contextNPCData = npcContext.在场数据块;
    const classicStory = classic && statePayload?.导演圣经
        ? 构建经典剧情提示词状态(
            规范化剧情状态(statePayload.剧情),
            规范化剧情规划状态(statePayload.剧情规划),
            statePayload.导演圣经
        )
        : undefined;
    const contextStoryPlan = 构建剧情安排(classicStory ? {
        ...statePayload,
        剧情: classicStory.story,
        剧情规划: classicStory.plan
    } : statePayload);
    const heroinePlanEnabled = openingConfig?.启用女主剧情规划 !== undefined
        ? openingConfig.启用女主剧情规划 === true
        : normalizedGameConfig.启用女主剧情规划 === true;
    const contextHeroinePlan = heroinePlanEnabled
        ? 构建女主剧情规划文本(statePayload)
        : '';
    const contextWorldState = 构建世界状态文本(statePayload);
    const contextWorldEventTiers = 构建世界事件分档上下文(statePayload);
    const contextNarrativeState = 构建叙事状态文本(statePayload);
    const contextEnvironmentState = 构建环境状态文本(statePayload);
    const contextRoleState = 构建角色状态文本(statePayload);
    const contextBattleState = 构建战斗状态文本(statePayload);
    const contextSectState = 构建门派状态文本(statePayload);
    const contextTaskState = 构建任务列表文本(statePayload);
    const contextAgreementState = 构建约定列表文本(statePayload);
    const narrativeConstraintBlock = 提取叙事约束块(
        statePayload?.角色?.天赋列表
    );
    const normalizedMemoryConfig = 规范化记忆配置(memoryConfig);
    const shortMemoryInjectLimit = Math.max(1, Number(normalizedMemoryConfig.短期记忆阈值) || 30);
    const shortMemoryEntries = options?.禁用短期记忆
        ? []
        : memoryData.短期记忆
            .slice(-shortMemoryInjectLimit)
            .map((item) => 格式化短期记忆展示文本(item))
            .filter(Boolean);
    const shortMemoryContext = options?.禁用短期记忆
        ? ''
        : shortMemoryEntries.length > 0
            ? `【短期记忆】\n${shortMemoryEntries.join('\n')}`
            : '';

    return {
        systemPrompt: [
            ...(narrativeConstraintBlock ? [narrativeConstraintBlock, ''] : []),
            promptHeader,
            difficultyPrompts,
            activePerspectiveContent,
            writeReqContent,
            contextMemory,
            contextStoryPlan,
            contextNPCData,
            contextHeroinePlan,
            contextWorldState,
            contextWorldEventTiers,
            contextNarrativeState,
            contextEnvironmentState,
            contextRoleState,
            contextBattleState,
            contextSectState,
            contextTaskState,
            contextAgreementState,
            cotPrompt
        ].filter(Boolean).join('\n\n'),
        shortMemoryContext,
        runtimePromptStates,
        contextPieces: {
            叙事约束提示词: narrativeConstraintBlock,
            AI角色声明: ai角色声明,
            worldPrompt: worldPrompt.trim(),
            地图建筑状态: contextMapAndBuilding,
            同人设定摘要: fandomSummaryPrompt,
            境界体系提示词: realmTemplatePrompt,
            otherPrompts: otherPrompts.trim(),
            难度设置提示词: difficultyPrompts.trim(),
            叙事人称提示词: activePerspectiveContent.trim(),
            字数设置提示词: writeReqContent.trim(),
            COT提示词: cotPrompt.trim(),
            格式提示词: formatPrompt.trim(),
            文风提示词: 文风提示词内容.trim(),
            输出协议提示词: outputProtocolPrompt,
            字数要求提示词: lengthRequirementPrompt,
            免责声明输出提示词: disclaimerRequirementPrompt,
            离场NPC档案: npcContext.离场数据块,
            长期记忆: longMemory,
            中期记忆: midMemory,
            在场NPC档案: contextNPCData,
            剧情安排: contextStoryPlan,
            女主剧情规划状态: contextHeroinePlan,
            世界状态: contextWorldState,
            环境状态: contextEnvironmentState,
            角色状态: contextRoleState,
            战斗状态: contextBattleState,
            门派状态: contextSectState,
            任务状态: contextTaskState,
            约定状态: contextAgreementState,
            叙事状态: contextNarrativeState
        }
    };
};
