import type { TavernCommand, GameResponse } from '../../types';
import type { 工具定义结构, 工具调用结构 } from '../../services/ai/chatCompletionClient';
import { 构建地点树 } from '../../utils/locationTree';
import { 构建地图人物标记 } from '../../utils/mapNpcLocation';
import { 是否可信角色发送者, 是否含姓名叙事污染 } from '../../utils/dialogueSpeakerGuard';
import { 去除展示引用括号 } from '../../utils/displayText';
import { 预置物品图片列表 } from '../../data/presetItemImages';
import {
    执行响应命令处理,
    type 响应命令处理状态,
    type 响应命令处理依赖
} from './responseCommandProcessor';

export type AgentSkillName =
    | 'skill_combat_cultivation'
    | 'skill_sect_management'
    | 'skill_preset_items'
    | 'skill_dialogue_format';

export const AGENT_BUILTIN_SKILLS: Record<Exclude<AgentSkillName, 'skill_preset_items'>, string> = {
    skill_combat_cultivation: [
        '【技能规范：战斗与修炼体系】',
        '1. 功法类型必须与兵器/招路匹配：剑法/刀法/拳法/掌法/指法/棍法/枪法/身法/心法/奇门。',
        '2. 功法简介必须结合门派传承、地域风物与具体招路描写，禁止通用套话模板。',
        '3. 战斗伤害与内力消耗须同步扣减 角色.当前血量 / 角色.当前内力 或 NPC 状态，不得只写正文不改数值。'
    ].join('\n'),
    skill_sect_management: [
        '【技能规范：宗门职级与兑换】',
        '1. 区分「职级」（掌门/副掌门/长老/执事/真传弟子/内门弟子/外门弟子/杂役弟子）与「职务」（外务执事/藏经阁值守等具体职责）。',
        '2. 门派名必须是 2-6 字纯中文专名，严禁使用句子片段或占位词。',
        '3. 聚宝阁兑换列表禁止生成「符纸一沓/空白符」等半成品，必须生成带效果数值的成品符箓（如爆炎符、清心符、御风符、金甲符）。',
        '4. 秘籍/心法/身法/剑法/刀法/拳谱即可修习的武学典籍，一律写入 藏经阁列表（id/名称/类型/品阶/简介/要求职位/要求累计贡献），严禁写入 兑换列表；兑换列表只放丹药/符箓/装备/材料等实物。',
        '5. 同门人数按金字塔分布：掌门 1 人，上层少、下层多，中间职级可以空缺，不要为每层硬塞一名占位同门。'
    ].join('\n'),
    skill_dialogue_format: [
        '【技能规范：正文对白与物品展示格式】',
        '1. 所有角色说出口的台词必须单独成行并指定说话人 sender（真实人物名或明确路人称谓，如「巡夜执事」）；身体部位、器物与抽象概念严禁作为 sender。',
        '2. 旁白中禁止出现长达数十上百字的无引号口语对白。',
        '3. 物品名称只在纯文本必要时提及，行动选项与任务描述中禁止残留《》或 <> 包裹物品名。'
    ].join('\n')
};

const 构建预置物品Skill文本 = (): string => {
    const 分组 = new Map<string, string[]>();
    for (const item of 预置物品图片列表) {
        const type = item.类型 || '杂物';
        const list = 分组.get(type) || [];
        if (list.length < 36) list.push(`${item.名称}(${item.品质})`);
        分组.set(type, list);
    }
    const lines = ['【技能规范：预置带图物品清单（优先选用）】'];
    for (const [type, items] of 分组.entries()) {
        lines.push(`- ${type}：${items.join('、')}`);
    }
    return lines.join('\n');
};

export type AgentCommittedTurn = {
    logs: Array<{ sender: string; text: string }>;
    actionOptions: string[];
    shortMemory: string;
};

export const 构建Agent引擎系统指令 = (options?: {
    叙事人称?: string;
    字数要求?: number;
    启用行动选项?: boolean;
}): string => {
    const pov = options?.叙事人称 || '第二人称';
    const minWords = Math.max(200, Number(options?.字数要求) || 1500);
    const needOptions = options?.启用行动选项 !== false;
    return [
        '【Agent 引擎多步工作流规范（高缓存单模型闭环）】',
        '你现在运行在《墨色江湖》本地 Agent 沙箱工作流中，可直接调用 tools 与本地状态沙箱交互：',
        '1. **按需查档**：不确定背包道具、特定 NPC 档案、门派同门、任务细节或地点拓扑时，先调用 `query_state_slice` 或 `query_map_tree`；需要战斗/宗门/物品/对白规范细节时，再调用 `load_skill` 按需装载。若当前上下文信息已足够，可直接跳过查询。',
        '2. **沙箱验改变量**：凡本回合涉及血量、内力、金钱、物品增减、好感变化、地图移动或任务推进，必须先调用 `validate_and_apply_commands` 提交完整变量命令批次。如果返回 `ok: false` 与 `errors`，请按错误原因修正路径或数值后重新调用（所有被拒批次不会污染草稿）。',
        `3. **格式校验并提交回合**：正文（不少于 ${minWords} 字，严格使用${pov}视角）、角色对白与${needOptions ? ' 3-5 条行动选项、' : ''}短期记忆准备好后，调用 \`commit_story_turn\` 提交最终回合。如果 \`commit_story_turn\` 返回格式错误，请按提示把错放的旁白对白拆行或修正 sender 后重试，直到返回 \`ok: true\`。`,
        '4. **兜底原则**：仅在工具均已完成且确认无法继续调用工具时，才直接输出 `<正文>...<短期记忆>...<命令>` 标签正文；严禁伪造工具返回或跳过未校验的新增物品属性。'
    ].join('\n');
};

export type AgentSandboxSimulateFn = (
    response: GameResponse,
    currentDraft: 响应命令处理状态,
    onCommandDiagnostic: (diagnostic: { command: TavernCommand; status: 'accepted' | 'rejected'; code?: string; reason?: string }) => void
) => 响应命令处理状态;

export type AgentSandboxContext = {
    draftState: 响应命令处理状态;
    deps?: 响应命令处理依赖;
    simulateCommands?: AgentSandboxSimulateFn;
    accumulatedCommands: TavernCommand[];
    committedTurn: AgentCommittedTurn | null;
    loadedSkills: string[];
    toolTrace: Array<{ name: string; ok: boolean; summary: string }>;
};

export const 创建Agent工具沙箱上下文 = (
    initialState: 响应命令处理状态,
    depsOrSimulator: 响应命令处理依赖 | AgentSandboxSimulateFn
): AgentSandboxContext => ({
    draftState: JSON.parse(JSON.stringify(initialState)) as 响应命令处理状态,
    ...(typeof depsOrSimulator === 'function'
        ? { simulateCommands: depsOrSimulator }
        : { deps: depsOrSimulator }),
    accumulatedCommands: [],
    committedTurn: null,
    loadedSkills: [],
    toolTrace: []
});

export const 构建Agent内置工具定义 = (): 工具定义结构[] => [
    {
        type: 'function',
        function: {
            name: 'query_state_slice',
            description: '按需查询当前存档的局部状态（背包物品、指定NPC档案、宗门同门名录、势力关系网、任务与约定、角色属性），避免上下文盲猜。',
            parameters: {
                type: 'object',
                properties: {
                    scope: {
                        type: 'string',
                        enum: ['inventory', 'npc_detail', 'sect_roster', 'world_factions', 'quests', 'role_stats'],
                        description: '要读取的状态切片'
                    },
                    keyword: {
                        type: 'string',
                        description: '可选筛选关键词（如 NPC 姓名、物品名、势力名）'
                    }
                },
                required: ['scope']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'query_map_tree',
            description: '查询六层地点树与当前房间节点 ID（DT-xxx）、可用子地点/同级地点以及各地点人物分布。',
            parameters: {
                type: 'object',
                properties: {
                    targetName: {
                        type: 'string',
                        description: '可选地点名称关键词，用于定位特定区域及子节点'
                    }
                }
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'load_skill',
            description: '按需加载专项规则或预置物品清单（战斗修炼、宗门管理、预置带图物品清单、对白与格式规范）。',
            parameters: {
                type: 'object',
                properties: {
                    skillName: {
                        type: 'string',
                        enum: ['skill_combat_cultivation', 'skill_sect_management', 'skill_preset_items', 'skill_dialogue_format'],
                        description: '要加载的技能包名称'
                    }
                },
                required: ['skillName']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'validate_and_apply_commands',
            description: '在本地沙箱试跑并校验状态变更命令（tavern_commands）。若返回 ok=false，请根据 errors 修正命令后重新调用本工具。',
            parameters: {
                type: 'object',
                properties: {
                    commands: {
                        type: 'array',
                        description: '待校验并应用的命令列表',
                        items: {
                            type: 'object',
                            properties: {
                                action: { type: 'string', enum: ['set', 'add', 'del', 'push'] },
                                key: { type: 'string', description: '状态路径，如 角色.当前血量 或 社交[0].是否在场' },
                                value: { description: '目标值' }
                            },
                            required: ['action', 'key']
                        }
                    }
                },
                required: ['commands']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'commit_story_turn',
            description: '校验并提交本回合最终正文段落（logs）、行动建议（actionOptions）与短期记忆摘要（shortMemory）。若对白格式不合规会返回报错供修正。',
            parameters: {
                type: 'object',
                properties: {
                    logs: {
                        type: 'array',
                        description: '按顺序排列的正文与对白段落列表',
                        items: {
                            type: 'object',
                            properties: {
                                sender: { type: 'string', description: '旁白填 "旁白"，角色台词填具体角色名' },
                                text: { type: 'string', description: '该段正文或角色台词内容' }
                            },
                            required: ['sender', 'text']
                        }
                    },
                    actionOptions: {
                        type: 'array',
                        items: { type: 'string' },
                        description: '3-5 条供玩家选择的后续行动建议'
                    },
                    shortMemory: {
                        type: 'string',
                        description: '本回合 1-2 句短期记忆摘要'
                    }
                },
                required: ['logs', 'actionOptions', 'shortMemory']
            }
        }
    }
];

const 解析工具参数 = (rawArgs: string): Record<string, any> => {
    try {
        const parsed = JSON.parse(rawArgs || '{}');
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
};

const 允许命令动作集合 = new Set(['set', 'add', 'del', 'push']);
const 口语自检正则 = /[吧呢吗啊嘛哦哟么][，。！？!?]?$|咱们|你们|他娘的|你懂|省得|不就是/u;

export const 执行Agent工具调用 = (
    toolCall: 工具调用结构,
    sandbox: AgentSandboxContext
): { ok: boolean; content: string } => {
    const name = toolCall?.function?.name || '';
    const args = 解析工具参数(toolCall?.function?.arguments || '{}');
    const st = sandbox.draftState;

    const finish = (ok: boolean, payload: Record<string, unknown>, summary: string) => {
        sandbox.toolTrace.push({ name, ok, summary });
        return { ok, content: JSON.stringify(payload) };
    };

    if (name === 'query_state_slice') {
        const scope = String(args.scope || '');
        const keyword = String(args.keyword || '').trim().toLowerCase();
        const role = (st.角色 || {}) as any;

        if (scope === 'inventory') {
            const items = Array.isArray(role.物品列表) ? role.物品列表 : [];
            const filtered = keyword
                ? items.filter((it: any) => String(it?.名称 || '').toLowerCase().includes(keyword))
                : items;
            return finish(true, {
                ok: true,
                scope,
                装备: role.装备 || {},
                金钱: role.金钱 || {},
                物品: filtered.slice(0, 40).map((it: any) => ({
                    ID: it?.ID, 名称: it?.名称, 类型: it?.类型, 品质: it?.品质, 数量: it?.堆叠数量 ?? 1
                }))
            }, `inventory:${filtered.length}`);
        }
        if (scope === 'npc_detail') {
            const social = Array.isArray(st.社交) ? st.社交 : [];
            const filtered = keyword
                ? social.filter((n: any) => String(n?.姓名 || '').toLowerCase().includes(keyword))
                : social;
            return finish(true, {
                ok: true,
                scope,
                npcs: filtered.slice(0, 15).map((n: any) => ({
                    ID: n?.ID,
                    姓名: n?.姓名,
                    身份: n?.身份,
                    是否在场: n?.是否在场 === true,
                    是否队友: n?.是否队友 === true,
                    好感度: n?.好感度,
                    当前位置: n?.当前位置 || n?.位置路径 || '',
                    外貌描写: n?.外貌描写 || '',
                    身材描写: n?.身材描写 || '',
                    核心性格特征: n?.核心性格特征 || ''
                }))
            }, `npc_detail:${filtered.length}`);
        }
        if (scope === 'sect_roster') {
            const sect = (st.玩家门派 || {}) as any;
            const members = Array.isArray(sect.重要成员) ? sect.重要成员 : [];
            return finish(true, {
                ok: true,
                scope,
                名称: sect.名称,
                玩家职位: sect.玩家职位,
                玩家贡献: sect.玩家贡献,
                重要成员: members.slice(0, 20).map((m: any) => ({ 姓名: m?.姓名, 身份: m?.身份, 境界: m?.境界 }))
            }, `sect_roster:${members.length}`);
        }
        if (scope === 'world_factions') {
            const factions = Array.isArray((st.世界 as any)?.势力列表) ? (st.世界 as any).势力列表 : [];
            return finish(true, {
                ok: true,
                scope,
                势力: factions.slice(0, 20).map((f: any) => ({
                    ID: f?.ID, 名称: f?.名称, 声望: f?.主角声望, 关系数: Object.keys(f?.关系网 || {}).length
                }))
            }, `world_factions:${factions.length}`);
        }
        if (scope === 'quests') {
            return finish(true, {
                ok: true,
                scope,
                任务列表: (st.任务列表 || []).slice(0, 15),
                约定列表: (st.约定列表 || []).slice(0, 15)
            }, `quests:${(st.任务列表 || []).length}`);
        }
        if (scope === 'role_stats') {
            return finish(true, {
                ok: true,
                scope,
                姓名: role.姓名,
                境界: role.境界,
                当前血量: role.当前血量,
                最大血量: role.最大血量,
                当前内力: role.当前内力,
                最大内力: role.最大内力,
                当前精力: role.当前精力,
                功法列表: (role.功法列表 || []).map((g: any) => ({ ID: g?.ID, 名称: g?.名称, 类型: g?.类型 }))
            }, 'role_stats');
        }
        return finish(false, { ok: false, error: `未知的 scope: ${scope}` }, 'unknown_scope');
    }

    if (name === 'query_map_tree') {
        const targetName = String(args.targetName || '').trim().toLowerCase();
        const tree = 构建地点树(st.世界 as any, st.环境 as any, st.社交 as any);
        const allNodes = Array.from(tree.节点映射.values());
        const roots = tree.根节点 ? [tree.根节点] : [];
        const markers = 构建地图人物标记(roots, tree.当前节点?.ID || '', st.社交 || [], (st.角色 as any)?.姓名 || '');
        const matched = targetName
            ? allNodes.filter((n) => String(n.名称 || '').toLowerCase().includes(targetName))
            : (tree.当前节点 ? [tree.当前节点, ...(tree.当前节点.子节点 || [])] : allNodes.slice(0, 12));
        return finish(true, {
            ok: true,
            当前面包屑: tree.面包屑.map((n) => `${n.名称}(${n.ID}:${n.层级})`),
            当前节点ID: tree.当前节点?.ID || '',
            节点详情: matched.slice(0, 20).map((n) => ({
                ID: n.ID,
                名称: n.名称,
                层级: n.层级,
                父级ID: n.父级ID || '',
                人物: (markers.get(n.ID) || []).map((m) => m.name)
            }))
        }, `map_nodes:${matched.length}`);
    }

    if (name === 'load_skill') {
        const skillName = String(args.skillName || '') as AgentSkillName;
        if (skillName === 'skill_preset_items') {
            if (!sandbox.loadedSkills.includes(skillName)) sandbox.loadedSkills.push(skillName);
            return finish(true, { ok: true, skillName, content: 构建预置物品Skill文本() }, `skill:${skillName}`);
        }
        const skillText = (AGENT_BUILTIN_SKILLS as Record<string, string>)[skillName];
        if (!skillText) {
            return finish(false, { ok: false, error: `未找到技能包: ${skillName}` }, `missing_skill:${skillName}`);
        }
        if (!sandbox.loadedSkills.includes(skillName)) sandbox.loadedSkills.push(skillName);
        return finish(true, { ok: true, skillName, content: skillText }, `skill:${skillName}`);
    }

    if (name === 'validate_and_apply_commands') {
        const rawCommands = Array.isArray(args.commands) ? args.commands : [];
        if (rawCommands.length === 0) {
            return finish(false, { ok: false, errors: ['commands 不能为空数组'] }, 'empty_commands');
        }
        const syntaxErrors: string[] = [];
        const validCommands: TavernCommand[] = [];
        rawCommands.forEach((cmd: any, idx: number) => {
            const action = String(cmd?.action || '').trim();
            const key = String(cmd?.key || '').trim();
            if (!允许命令动作集合.has(action)) {
                syntaxErrors.push(`第 ${idx + 1} 条命令 action="${action}" 非法，仅支持 set/add/del/push`);
                return;
            }
            if (!key) {
                syntaxErrors.push(`第 ${idx + 1} 条命令缺少 key 路径`);
                return;
            }
            validCommands.push({ action: action as TavernCommand['action'], key, value: cmd?.value });
        });
        if (syntaxErrors.length > 0) {
            return finish(false, {
                ok: false,
                errors: syntaxErrors,
                hint: '请修正非法命令格式后重新调用 validate_and_apply_commands'
            }, `syntax_err:${syntaxErrors.length}`);
        }

        const rejected: Array<{ key: string; reason: string; code?: string }> = [];
        let acceptedCount = 0;
        const fakeResponse: GameResponse = {
            logs: [],
            tavern_commands: validCommands
        } as unknown as GameResponse;

        const onDiagnostic = (diag: { command: TavernCommand; status: 'accepted' | 'rejected'; code?: string; reason?: string }) => {
            if (diag.status === 'rejected') {
                rejected.push({
                    key: diag.command.key,
                    reason: diag.reason || '被命令安全规则拒绝',
                    code: diag.code
                });
            } else {
                acceptedCount += 1;
            }
        };

        const nextDraft = sandbox.simulateCommands
            ? sandbox.simulateCommands(fakeResponse, JSON.parse(JSON.stringify(st)) as 响应命令处理状态, onDiagnostic)
            : (sandbox.deps
                ? 执行响应命令处理(
                    fakeResponse,
                    JSON.parse(JSON.stringify(st)) as 响应命令处理状态,
                    sandbox.deps,
                    undefined,
                    {
                        executionMode: 'review-apply',
                        onCommandDiagnostic: onDiagnostic
                    }
                )
                : JSON.parse(JSON.stringify(st)) as 响应命令处理状态);

        if (rejected.length > 0) {
            return finish(false, {
                ok: false,
                acceptedCount,
                errors: rejected.map((r) => `命令 [${r.key}] 被拒绝(${r.code || 'invalid'}): ${r.reason}`),
                hint: '所有命令均未提交到草稿，请按上述原因修正后重新提交完整批次。'
            }, `rejected:${rejected.length}`);
        }

        sandbox.draftState = nextDraft;
        sandbox.accumulatedCommands.push(...validCommands);
        return finish(true, {
            ok: true,
            appliedCount: validCommands.length,
            totalAccumulatedCommands: sandbox.accumulatedCommands.length
        }, `applied:${validCommands.length}`);
    }

    if (name === 'commit_story_turn') {
        const rawLogs = Array.isArray(args.logs) ? args.logs : [];
        const rawOptions = Array.isArray(args.actionOptions) ? args.actionOptions : [];
        const shortMemory = String(args.shortMemory || '').trim();
        const errors: string[] = [];

        if (rawLogs.length === 0) {
            errors.push('logs 不能为空，至少包含一条正文或对白。');
        }
        const normalizedLogs = rawLogs
            .map((entry: any) => ({
                sender: String(entry?.sender || '旁白').trim() || '旁白',
                text: String(entry?.text || '').trim()
            }))
            .filter((entry) => entry.text.length > 0);

        const knownSpeakers = [
            String((sandbox.draftState.角色 as any)?.姓名 || '').trim(),
            ...(Array.isArray(sandbox.draftState.社交) ? sandbox.draftState.社交.map((npc: any) => String(npc?.姓名 || '').trim()) : [])
        ].filter(Boolean);

        normalizedLogs.forEach((entry, idx) => {
            if (entry.sender !== '旁白' && entry.sender !== '判定') {
                if (是否含姓名叙事污染(entry.sender) || !是否可信角色发送者(entry.sender, { knownSpeakers })) {
                    errors.push(`第 ${idx + 1} 段 sender="${entry.sender}" 不是合法角色名，若为动作/器物请改为「旁白」。`);
                }
            } else if (entry.sender === '旁白' && entry.text.length <= 200 && 口语自检正则.test(entry.text) && !/[「“"]/.test(entry.text)) {
                errors.push(`第 ${idx + 1} 段旁白疑似包含未标注说话人的口语对话（"${entry.text.slice(0, 30)}..."），请拆分为独立角色对白段。`);
            }
        });

        if (errors.length > 0) {
            return finish(false, {
                ok: false,
                errors,
                hint: '请修正正文对白格式后重新调用 commit_story_turn。'
            }, `commit_err:${errors.length}`);
        }

        const actionOptions = rawOptions
            .map((opt: unknown) => 去除展示引用括号(String(opt || '')).trim())
            .filter(Boolean);

        sandbox.committedTurn = {
            logs: normalizedLogs,
            actionOptions,
            shortMemory
        };
        return finish(true, {
            ok: true,
            committed: true,
            logCount: normalizedLogs.length,
            optionCount: actionOptions.length
        }, `committed:${normalizedLogs.length}`);
    }

    return finish(false, { ok: false, error: `未知工具: ${name}` }, `unknown_tool:${name}`);
};
