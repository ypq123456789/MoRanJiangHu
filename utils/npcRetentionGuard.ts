import type { GameResponse, TavernCommand } from '../types';
import { normalizeNpcNameKey, 是代称式NPC称呼 } from './npcName';
import { normalizeStateCommandKey } from './stateHelpers';

const 深拷贝 = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const 规范化NPC键 = normalizeNpcNameKey;
const 读取NPC显示姓名 = (npc: any): unknown => npc?.姓名 || npc?.名称 || npc?.name;

const 读取NPC键列表 = (npc: any): string[] => {
    if (!npc || typeof npc !== 'object' || Array.isArray(npc)) return [];
    return [
        npc.id,
        npc.ID,
        npc.姓名,
        npc.名称,
        ...(Array.isArray(npc.曾用名) ? npc.曾用名 : [])
    ]
        .map(规范化NPC键)
        .filter(Boolean);
};

const NPC互相匹配 = (left: any, right: any): boolean => {
    const leftKeys = 读取NPC键列表(left);
    const rightKeys = new Set(读取NPC键列表(right));
    return leftKeys.length > 0 && leftKeys.some((key) => rightKeys.has(key));
};

const 是普通对象 = (value: unknown): value is Record<string, unknown> => (
    Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

/** 判断一个文本值是否"实质为空"（空字符串、纯空白、null、undefined） */
export const 实质为空文本 = (value: unknown): boolean => (
    value === undefined || value === null || (typeof value === 'string' && !value.trim())
);

/** 判断一个姓名/名称值是否是自动生成的占位名（如 "角色0"、"角色1"、"未命名功法1"、"势力 1"、"npc_0" 等） */
export const 是否占位名 = (value: unknown): boolean => {
    if (typeof value !== 'string' || !value.trim()) return true;
    const trimmed = value.trim();
    return /^(角色|未命名功法|未命名武功|势力\s*)\d+$/u.test(trimmed)
        || /^新NPC\d*$/u.test(trimmed)
        || /^npc_\d+$/i.test(trimmed)
        || /^FCT-\d+$/i.test(trimmed);
};

// 姓名保护的身份查找：整数组不能按索引对应；稳定 ID 优先，缺 ID 时才用精确姓名/曾用名。
export const 查找姓名保护对应NPC = (candidate: any, currentSocial: any[]): any | undefined => {
    const id = 规范化NPC键(candidate?.id || candidate?.ID);
    const list = Array.isArray(currentSocial) ? currentSocial : [];
    if (id) {
        const byId = list.find(npc => 规范化NPC键(npc?.id || npc?.ID) === id);
        if (byId) return byId;
    }
    const name = 规范化NPC键(读取NPC显示姓名(candidate));
    if (!name) return undefined;
    return list.find(npc => {
        const existingId = 规范化NPC键(npc?.id || npc?.ID);
        if (id && existingId && id !== existingId) return false;
        return [读取NPC显示姓名(npc), ...(Array.isArray(npc?.曾用名) ? npc.曾用名 : [])]
            .some(value => 规范化NPC键(value) === name);
    });
};

export const 检测NPC姓名改写风险命令 = (commands: any[], currentSocial: any[]): string[] => {
    const issues: string[] = [];
    const compare = (previous: any, nextName: unknown, label: string) => {
        const currentKey = 规范化NPC键(previous?.姓名);
        const nextKey = 规范化NPC键(nextName);
        if (!currentKey || !nextKey || currentKey === nextKey) return;
        // 改名只允许「临时称呼 → 真名」：占位名（角色9）与代称式称呼（青衣女子）可以被真名替换；
        // 真名互改、真名改成临时称呼、代称之间互改都必须拦截。
        // 整项写入 `set 社交[i] = {...}` 也走这里，所以目标名同样要校验。
        const 当前是临时称呼 = 是否占位名(previous?.姓名) || 是代称式NPC称呼(previous?.姓名);
        const 目标是真名 = !是否占位名(nextName) && !是代称式NPC称呼(nextName);
        if (!(当前是临时称呼 && 目标是真名)) {
            issues.push(`${label}.姓名：${previous.姓名} -> ${String(nextName)}`);
        }
    };
    (Array.isArray(commands) ? commands : []).forEach(cmd => {
        if ((cmd?.action || 'set') !== 'set') return;
        const key = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
        if (key === 'gameState.社交' && Array.isArray(cmd.value)) {
            cmd.value.forEach(npc => compare(查找姓名保护对应NPC(npc, currentSocial), 读取NPC显示姓名(npc), `社交[${npc?.id || npc?.ID || npc?.姓名}]`));
            return;
        }
        const match = key.match(/^gameState\.社交\[(\d+)\](\.姓名)?$/);
        if (!match) return;
        const index = Number(match[1]);
        const previous = match[2] ? currentSocial?.[index]
            : (查找姓名保护对应NPC(cmd.value, currentSocial) || currentSocial?.[index]);
        compare(previous, match[2] ? cmd.value : 读取NPC显示姓名(cmd.value), `社交[${index}]`);
    });
    return issues;
};

/** 需要在深合并中做空值保护的关键字段（名称类字段） */
const 名称保护字段 = new Set(['姓名', '名称', 'name', 'Name', 'ID', 'id']);

const 深合并保留NPC字段 = (previous: any, next: any): any => {
    if (Array.isArray(next)) return 深拷贝(next);
    if (!是普通对象(next)) return 深拷贝(next);
    const result = 是普通对象(previous) ? 深拷贝(previous) : {};
    Object.entries(next).forEach(([key, value]) => {
        if (value === undefined) return;
        if (key === '姓名' && 规范化NPC键(result[key]) && 规范化NPC键(result[key]) === 规范化NPC键(value)) return;
        // 名称字段空值保护：当新值为空或占位名，且旧值有真实名称时，保留旧值
        if (名称保护字段.has(key) && 实质为空文本(value) && !实质为空文本(result[key]) && !是否占位名(result[key])) {
            return; // 保留旧的真实名称，不覆盖
        }
        // 名称字段占位名保护：当新值是占位名但旧值有真实名称时，保留旧值
        if (名称保护字段.has(key) && 是否占位名(value) && !是否占位名(result[key]) && !实质为空文本(result[key])) {
            return; // 保留旧的真实名称，不用占位名覆盖
        }
        if (是普通对象(result[key]) && 是普通对象(value)) {
            result[key] = 深合并保留NPC字段(result[key], value);
            return;
        }
        result[key] = 深拷贝(value);
    });
    return result;
};

export const 合并保留既有NPC列表 = (
    previousList: any[],
    nextList: any[],
    playerName?: string
): { 列表: any[]; 恢复数量: number; 恢复名称: string[]; 合并数量: number; 是否变更: boolean } => {
    const previous = Array.isArray(previousList) ? previousList : [];
    const next = Array.isArray(nextList) ? nextList : [];
    if (previous.length <= 0) return { 列表: next, 恢复数量: 0, 恢复名称: [], 合并数量: 0, 是否变更: false };

    const result = 深拷贝(next);
    const restoredNames: string[] = [];
    let mergedCount = 0;
    const playerNormKey = playerName ? 规范化NPC键(playerName) : '';

    // 预建 ID → index 映射，用于当姓名匹配失败时用 ID 做第二道匹配
    const nextIdMap = new Map<string, number>();
    result.forEach((npc: any, idx: number) => {
        const id = 规范化NPC键(npc?.id || npc?.ID);
        if (id) nextIdMap.set(id, idx);
    });

    previous.forEach((npc, index) => {
        if (!npc || typeof npc !== 'object' || Array.isArray(npc)) return;
        // 跳过与主角同名的NPC，防止主角被NPC化
        if (playerNormKey) {
            const npcKey = 规范化NPC键(npc?.姓名);
            if (npcKey && npcKey === playerNormKey) return;
        }
        // 第一道匹配：用 NPC互相匹配（基于 id + 姓名键列表）
        let existingIndex = result.findIndex((candidate) => NPC互相匹配(npc, candidate));
        // 第二道匹配：用稳定 ID 匹配（当 NPC互相匹配 因为占位名导致姓名不匹配时）
        if (existingIndex < 0) {
            const npcId = 规范化NPC键(npc?.id || npc?.ID);
            if (npcId && nextIdMap.has(npcId)) {
                existingIndex = nextIdMap.get(npcId)!;
            }
        }
        if (existingIndex >= 0) {
            result[existingIndex] = 深合并保留NPC字段(npc, result[existingIndex]);
            mergedCount += 1;
            return;
        }
        const insertIndex = Math.max(0, Math.min(index, result.length));
        result.splice(insertIndex, 0, 深拷贝(npc));
        const label = typeof npc?.姓名 === 'string' && npc.姓名.trim()
            ? npc.姓名.trim()
            : (typeof npc?.id === 'string' ? npc.id.trim() : `社交[${index}]`);
        restoredNames.push(label);
    });

    return {
        列表: result,
        恢复数量: restoredNames.length,
        恢复名称: restoredNames,
        合并数量: mergedCount,
        是否变更: restoredNames.length > 0 || mergedCount > 0
    };
};

const 读取命令动作 = (cmd: any): string => (
    typeof cmd?.action === 'string' && cmd.action.trim()
        ? cmd.action.trim()
        : 'set'
);

const 读取命令路径 = (cmd: any): string => (
    normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '')
);

const 命令路径指向社交整项 = (normalizedKey: string): boolean => (
    /^gameState\.社交(?:$|\[\d+\]$)/.test(normalizedKey)
);

const 命令路径指向社交数组 = (normalizedKey: string): boolean => normalizedKey === 'gameState.社交';

const 命令描述 = (cmd: any): string => {
    const action = 读取命令动作(cmd);
    const key = 读取命令路径(cmd) || String(cmd?.key || '');
    return `${action} ${key}`;
};

export const 检测社交删除风险命令 = (
    commands: TavernCommand[] | any[],
    currentSocial: any[]
): string[] => {
    const social = Array.isArray(currentSocial) ? currentSocial : [];
    if (!Array.isArray(commands) || commands.length <= 0 || social.length <= 0) return [];

    const issues: string[] = [];
    commands.forEach((cmd: any) => {
        const action = 读取命令动作(cmd);
        const normalizedKey = 读取命令路径(cmd);
        if (!normalizedKey.startsWith('gameState.社交')) return;

        if (action === 'delete' && 命令路径指向社交整项(normalizedKey)) {
            issues.push(`${命令描述(cmd)} 会删除既有 NPC`);
            return;
        }

        if (action === 'set' && 命令路径指向社交数组(normalizedKey)) {
            if (!Array.isArray(cmd?.value)) {
                issues.push(`${命令描述(cmd)} 会把社交列表替换为非数组`);
                return;
            }
            const retained = 合并保留既有NPC列表(social, cmd.value);
            if (retained.恢复数量 > 0) {
                issues.push(`${命令描述(cmd)} 缺失既有 NPC：${retained.恢复名称.join('、')}`);
            }
            return;
        }

        const slotMatch = normalizedKey.match(/^gameState\.社交\[(\d+)\]$/);
        if (action === 'set' && slotMatch) {
            const index = Number(slotMatch[1]);
            const currentNpc = social[index];
            if (!currentNpc) return;
            const nextValue = cmd?.value;
            if (!nextValue || typeof nextValue !== 'object' || Array.isArray(nextValue)) {
                issues.push(`${命令描述(cmd)} 会清空既有 NPC`);
                return;
            }
            if (!NPC互相匹配(currentNpc, nextValue)) {
                const label = currentNpc?.姓名 || currentNpc?.id || `社交[${index}]`;
                issues.push(`${命令描述(cmd)} 会替换既有 NPC：${label}`);
            }
        }
    });

    return issues;
};

export const 命令存在社交删除风险 = (cmd: TavernCommand | any, currentSocial: any[]): boolean => (
    检测社交删除风险命令([cmd], currentSocial).length > 0
);

const 明确性别值集合 = new Set(['男', '女', '男娘', '扶她']);
const 性别变更正文依据正则 = /(?:性转|转性|变性|化作(?:女|男)|化为(?:女身|男身|女子|男子)|变成(?:了)?(?:女人|女子|女孩|男人|男子|男孩|男娘|扶她)|女扮男装|男扮女装|恢复(?:女身|女儿身|男儿身|原貌)|本就是(?:女人|女子|女孩|男人|男子)|原来(?:竟)?是(?:女人|女子|女孩|男人|男子)|实为(?:女人|女子|男人|男子)|性别(?:有误|错记|写错|弄错)|档案(?:有误|错记|写错|弄错))/u;
const 性别变更否定正则 = /(?:并非|不是|没有|并未|未曾|尚未|不曾|差点|险些|只是开玩笑|并非真)(?:[^。！？；;\n\r]{0,12})(?:性转|转性|变性|变成|女扮男装|男扮女装)/u;
const 档案占位文本正则 = /^(?:未知|不详|待补充|待后续|待完善|未提供|未填写|暂无|剧情对话人物|普通|正常|略)$/u;

const 标准化字段比较值 = (value: unknown): string => {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value.trim().replace(/\s+/g, '');
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (typeof value === 'object') {
        try {
            return JSON.stringify(value);
        } catch {
            return '';
        }
    }
    return String(value).trim();
};

const 是已确立档案字段值 = (value: unknown): boolean => {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0;
    const text = 标准化字段比较值(value);
    return text.length > 0 && !档案占位文本正则.test(text);
};

const 提取档案保护事实文本 = (response?: GameResponse): string => {
    if (!response || typeof response !== 'object') return '';
    const parts: string[] = [];
    if (typeof (response as any).body === 'string') parts.push((response as any).body);
    if (typeof (response as any).正文 === 'string') parts.push((response as any).正文);
    if (Array.isArray(response.logs)) {
        response.logs.forEach((log: any) => {
            if (typeof log?.text === 'string') parts.push(log.text);
            if (typeof log?.content === 'string') parts.push(log.content);
        });
    }
    return parts.join('\n');
};

const NPC已有明确姓名 = (npc: any): boolean => {
    const name = 读取NPC显示姓名(npc);
    return typeof name === 'string'
        && Boolean(name.trim())
        && !是否占位名(name)
        && !是代称式NPC称呼(name);
};

const NPC存在性别变更依据 = (
    npc: any,
    nextGender: string,
    index: number,
    response?: GameResponse,
    options?: { beforeSocial?: any[]; reviewNotes?: string }
): boolean => {
    const beforeNpc = options?.beforeSocial?.[index];
    const beforeGender = typeof beforeNpc?.性别 === 'string' ? beforeNpc.性别.trim() : '';
    if (beforeGender && beforeGender === nextGender) return true;

    const notes = typeof options?.reviewNotes === 'string' ? options.reviewNotes.trim() : '';
    const oldGender = typeof npc?.性别 === 'string' ? npc.性别.trim() : '';
    if (
        (options?.beforeSocial !== undefined || options?.reviewNotes !== undefined)
        && typeof npc?.性转记录 === 'string'
        && oldGender
        && npc.性转记录.includes(`${nextGender}->${oldGender}`)
    ) {
        return true;
    }
    const names = [读取NPC显示姓名(npc), ...(Array.isArray(npc?.曾用名) ? npc.曾用名 : [])]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim());
    if (notes && (/性别|性转|还原|恢复|女一|覆盖/.test(notes) || names.some((n) => notes.includes(n)))) {
        return true;
    }

    const factText = 提取档案保护事实文本(response);
    if (!factText.trim()) return false;
    return factText
        .split(/[。！？!?；;\n\r]+/u)
        .map((s) => s.trim())
        .filter(Boolean)
        .some((sentence) => (
            names.some((name) => sentence.includes(name))
            && 性别变更正文依据正则.test(sentence)
            && !性别变更否定正则.test(sentence)
        ));
};

const 核心体貌档案字段列表 = ['年龄', '外貌描写', '身材描写', '核心性格特征', '出身背景'] as const;

const 扫描NPC档案覆写风险 = (
    commands: TavernCommand[] | any[],
    currentSocial: any[],
    response?: GameResponse,
    options?: { beforeSocial?: any[]; reviewNotes?: string }
): { issues: string[]; riskyIndices: Set<number> } => {
    const social = Array.isArray(currentSocial) ? currentSocial : [];
    const issues: string[] = [];
    const riskyIndices = new Set<number>();
    if (!Array.isArray(commands) || commands.length <= 0 || social.length <= 0) {
        return { issues, riskyIndices };
    }

    const 身份写入记录 = new Map<number, number[]>();
    const 体貌写入记录 = new Map<number, number[]>();

    const 记录跨角色性别变更 = (npc: any, index: number, nextGenderRaw: unknown, cmdIndex: number) => {
        if (!NPC已有明确姓名(npc)) return;
        const oldGender = typeof npc?.性别 === 'string' ? npc.性别.trim() : '';
        const nextGender = typeof nextGenderRaw === 'string' ? nextGenderRaw.trim() : '';
        if (!明确性别值集合.has(oldGender) || !nextGender || oldGender === nextGender) return;
        if (NPC存在性别变更依据(npc, nextGender, index, response, options)) return;
        const label = String(读取NPC显示姓名(npc) || `社交[${index}]`);
        issues.push(`${label}.性别：${oldGender} -> ${nextGender}（缺少正文性转或性别纠错依据）`);
        riskyIndices.add(cmdIndex);
    };

    const 标记批次字段 = (
        map: Map<number, number[]>,
        index: number,
        cmdIndex: number
    ) => {
        const list = map.get(index) || [];
        list.push(cmdIndex);
        map.set(index, list);
    };

    commands.forEach((cmd: any, cmdIndex: number) => {
        const action = 读取命令动作(cmd);
        if (action !== 'set') return;
        const key = 读取命令路径(cmd);
        const match = key.match(/^gameState\.社交\[(\d+)\](?:\.([^.\[]+))?$/u);
        if (!match) return;
        const index = Number(match[1]);
        if (!Number.isInteger(index) || index < 0 || index >= social.length) return;
        const npc = social[index];
        if (!npc || typeof npc !== 'object' || !NPC已有明确姓名(npc)) return;
        const field = match[2] || '';

        if (field === '性别') {
            记录跨角色性别变更(npc, index, cmd?.value, cmdIndex);
            return;
        }

        if (!field && 是普通对象(cmd?.value)) {
            if ('性别' in cmd.value) {
                记录跨角色性别变更(npc, index, cmd.value.性别, cmdIndex);
            }
            const beforeNpc = options?.beforeSocial?.[index];
            const 改写身份 = '身份' in cmd.value
                && 是已确立档案字段值(npc.身份)
                && 是已确立档案字段值(cmd.value.身份)
                && 标准化字段比较值(cmd.value.身份) !== 标准化字段比较值(npc.身份)
                && (!beforeNpc || 标准化字段比较值(cmd.value.身份) !== 标准化字段比较值(beforeNpc.身份));
            const 改写体貌数 = 核心体貌档案字段列表.filter((k) => (
                k in cmd.value
                && 是已确立档案字段值(npc[k])
                && 是已确立档案字段值(cmd.value[k])
                && 标准化字段比较值(cmd.value[k]) !== 标准化字段比较值(npc[k])
                && (!beforeNpc || 标准化字段比较值(cmd.value[k]) !== 标准化字段比较值(beforeNpc[k]))
            )).length;
            if (改写身份 && 改写体貌数 >= 1) {
                const label = String(读取NPC显示姓名(npc) || `社交[${index}]`);
                issues.push(`${label} 整槽同时改写既有身份与核心体貌档案`);
                riskyIndices.add(cmdIndex);
            }
            return;
        }

        const beforeNpc = options?.beforeSocial?.[index];
        if (
            field === '身份'
            && 是已确立档案字段值(npc.身份)
            && 是已确立档案字段值(cmd?.value)
            && 标准化字段比较值(cmd.value) !== 标准化字段比较值(npc.身份)
            && (!beforeNpc || 标准化字段比较值(cmd.value) !== 标准化字段比较值(beforeNpc.身份))
        ) {
            标记批次字段(身份写入记录, index, cmdIndex);
            return;
        }

        if (
            (核心体貌档案字段列表 as readonly string[]).includes(field)
            && 是已确立档案字段值(npc[field])
            && 是已确立档案字段值(cmd?.value)
            && 标准化字段比较值(cmd.value) !== 标准化字段比较值(npc[field])
            && (!beforeNpc || 标准化字段比较值(cmd.value) !== 标准化字段比较值(beforeNpc[field]))
        ) {
            标记批次字段(体貌写入记录, index, cmdIndex);
        }
    });

    身份写入记录.forEach((identityCmdIndices, index) => {
        const bodyCmdIndices = 体貌写入记录.get(index) || [];
        if (bodyCmdIndices.length <= 0) return;
        const npc = social[index];
        const notes = typeof options?.reviewNotes === 'string' ? options.reviewNotes.trim() : '';
        if (notes && (notes.includes(String(读取NPC显示姓名(npc) || '')) || /恢复|修正|女一|覆盖/.test(notes))) {
            return;
        }
        const label = String(读取NPC显示姓名(npc) || `社交[${index}]`);
        issues.push(`${label} 同回合同时改写既有身份与核心体貌档案（疑似将其他人物信息误写进既有角色）`);
        identityCmdIndices.forEach((i) => riskyIndices.add(i));
        bodyCmdIndices.forEach((i) => riskyIndices.add(i));
    });

    return {
        issues: Array.from(new Set(issues)),
        riskyIndices
    };
};

export const 检测NPC档案覆写风险命令 = (
    commands: TavernCommand[] | any[],
    currentSocial: any[],
    response?: GameResponse,
    options?: { beforeSocial?: any[]; reviewNotes?: string }
): string[] => 扫描NPC档案覆写风险(commands, currentSocial, response, options).issues;

export const 提取NPC档案覆写风险命令索引 = (
    commands: TavernCommand[] | any[],
    currentSocial: any[],
    response?: GameResponse,
    options?: { beforeSocial?: any[]; reviewNotes?: string }
): Set<number> => 扫描NPC档案覆写风险(commands, currentSocial, response, options).riskyIndices;
