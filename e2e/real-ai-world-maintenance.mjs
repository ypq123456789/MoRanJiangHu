// 真实 AI 集成验证：Node 侧调用真实模型 + 导演后处理，断言世界池确定性维护生效。
// 不进日常测试套件；用 tsx/vite-node 加载 TS 模块。
const KEY = process.env.MORAN_E2E_AI_API_KEY || '';
const BASE = process.env.MORAN_E2E_AI_BASE_URL || 'https://robin.bacon123.eu.org/v1';
const MODEL = process.env.MORAN_E2E_AI_MODEL || 'gemini-neon';

if (!KEY) throw new Error('缺少 MORAN_E2E_AI_API_KEY');

const log = (phase, data) => console.log(JSON.stringify({ t: new Date().toISOString().slice(11, 19), phase, ...data }));

// 1) 先验证真实模型可用
const resp = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: '只回复：OK' }], max_tokens: 8 })
});
const raw = await resp.text();
log('model-probe', { status: resp.status, model: MODEL, ok: /OK/.test(raw) });
if (!resp.ok || !/OK/.test(raw)) throw new Error(`模型不可用: ${raw.slice(0, 200)}`);

// 2) 用 vite-node 加载 TS 模块
const { ViteNodeServer } = await import('vite-node/server');
const { ViteNodeRunner } = await import('vite-node/client');
const { createServer } = await import('vite');
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const server = new ViteNodeServer(vite);
const runner = new ViteNodeRunner({
    root: process.cwd(),
    server,
    fetchModule: (id) => server.fetchModule(id, 'ssr'),
    resolveId: (id, importer) => server.resolveId(id, importer)
});

const { 维护到期世界池 } = await runner.executeFile('engine/storyV2/worldMaintenance.ts');
const { 执行导演后处理V2 } = await runner.executeFile('engine/storyV2/directorPostTurn.ts');
const { 创建空白导演圣经 } = await runner.executeFile('models/directorBible.ts');
log('modules-loaded');

// 3) 让真实模型产出导演 JSON（带一个到期的进行中事件 + 一个到期 NPC）
const 导演提示 = `你是导演引擎。只输出一个 JSON 对象，不要解释。
格式：{"环境变更":{"推进分钟数":0},"主角变化":{},"势力声望更新":[],"已知局外人物":[],"社交人物更新":[],"伏笔迁移":[],"新增伏笔":[],"幕后人物推进":[],"新世界事件":[],"女主规划更新":{},"动态重规划":{"需要重规划":false,"重规划原因":"","推进到幕次":null,"修订当前幕核心矛盾":"","修订当前幕破局路径":"","因果偏移摘要":""},"下回合导演简报":{"本回合舞台焦点":"x","必须守住的悬念或冲突":"x","即将落地的外溢世界波及":[],"在场人物私密动向提示":[],"下一拍预计走向":"x"}}`;
const directorResp = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'system', content: 导演提示 }, { role: 'user', content: '生成一条合法的导演输出 JSON' }],
        temperature: 0.2,
        max_tokens: 1500
    })
});
const directorRaw = await directorResp.text();
log('director-model', { status: directorResp.status, len: directorRaw.length });
const parsed = JSON.parse(directorRaw);
const content = parsed?.choices?.[0]?.message?.content || '';
const jsonMatch = content.match(/\{[\s\S]*\}/);
if (!jsonMatch) throw new Error(`导演输出无 JSON: ${content.slice(0, 200)}`);
const directorJson = jsonMatch[0];
log('director-json', { len: directorJson.length, envPatch: (() => { try { return JSON.parse(directorJson).环境变更; } catch { return null; } })() });

// 4) 构造状态：进行中事件到期 + NPC 行动到期，跑真实导演后处理
const base = {
    turnIndex: 0,
    gameInitialTime: '3027:09:14:13:45',
    worldPrompt: '修真世界',
    directorBible: 创建空白导演圣经(),
    角色: { 姓名: '测试主角', 当前血量: 100, 最大血量: 100 },
    环境: { 时间: '3027:09:14:13:45', 大地点: '青石镇', 中地点: '镇外', 小地点: '矿洞', 具体地点: '入口' },
    社交: [],
    世界: {
        地图层级: [], 势力列表: [], 江湖史册: [], 已结算事件: [],
        待执行事件: [],
        进行中事件: [{
            事件名: '散修盟清剿邪修',
            类型: '正邪冲突',
            事件说明: '散修盟集结清剿山贼',
            开始时间: '3027:09:10:08:00',
            预计结束时间: '3027:09:12:08:00',
            当前进展: '已完成合围',
            已产生影响: ['山道恢复通行'],
            关联人物: [], 关联势力: ['散修盟'], 关联地点: [],
            关联分解组: [], 关联分歧线: [], 主角参与度: 0.2
        }],
        活跃NPC列表: [{
            姓名: '周游', 所属势力: '散修盟', 当前位置: '山道', 当前状态: '清剿中',
            当前行动: '围剿山寨', 行动开始时间: '3027:09:10:08:00', 行动结束时间: '3027:09:12:08:00'
        }]
    },
    剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] },
    剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] },
    女主剧情规划: undefined,
    记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
    历史记录: [], 任务列表: [], 世界大事: []
};

const result = await 执行导演后处理V2({
    state: base,
    apiConfig: { id: 'e2e', 名称: 'robin', 供应商: 'openai_compatible', baseUrl: BASE, apiKey: KEY, model: MODEL },
    storyResponse: { logs: [{ sender: '旁白', text: '山道传来消息，散修盟已收兵。' }], shortTerm: '', tavern_commands: [] },
    stream: false,
    playerInput: '继续'
});
const w = result.nextState.世界;
const assertions = {
    维护摘要包含到期结算: result.nextState.世界大事.some((t) => t.includes('到期结算')),
    已结算事件新增: w.已结算事件.some((e) => e.事件名 === '散修盟清剿邪修'),
    江湖史册新增: w.江湖史册.some((e) => e.标题 === '散修盟清剿邪修'),
    后台NPC标注待结算: w.活跃NPC列表.some((n) => n.姓名 === '周游' && n.当前状态 === '待结算'),
    未伪造结算结果: !w.活跃NPC列表.find((n) => n.姓名 === '周游')?.settlement
};
log('assertions', assertions);
log('summary', {
    进行中: w.进行中事件.length,
    已结算: w.已结算事件.length,
    史册: w.江湖史册.length,
    NPC状态: w.活跃NPC列表.map((n) => `${n.姓名}:${n.当前状态}`),
    世界大事: result.nextState.世界大事.slice(-3)
});
const allPass = Object.values(assertions).every(Boolean);
log(allPass ? 'PASS' : 'FAIL', { allPass, directorMs: result.directorMs });
if (!allPass) process.exitCode = 1;
await vite.close();
