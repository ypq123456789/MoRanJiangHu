export type 插件权限 = 'generate' | 'variables' | 'events' | 'ui' | 'request.transform' | 'request.system';
export type 插件模式 = 'safe' | 'expert';

export interface 插件条目 {
  id: string;
  name: string;
  version: string;
  mode: 插件模式;
  code: string;
  hash: string;
  enabled: boolean;
  permissions: 插件权限[];
  quotaPerDay: number;
  createdAt: number;
}

export interface 声明式面板 {
  title: string;
  elements: Array<{
    type: 'text' | 'button' | 'input';
    id?: string;
    text?: string;
    placeholder?: string;
  }>;
}

export interface JsonPatch操作 {
  op: 'add' | 'replace' | 'remove';
  path: string;
  value?: unknown;
}

export interface 插件消息 {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  [k: string]: unknown;
}

export type 改写处理器 = (kind: string, messages: 插件消息[]) => Promise<JsonPatch操作[] | null>;

export const 专家确认短语 = '我理解风险，开启专家模式';
export const 插件存储键 = 'moranjianghu.plugins.v1';
export const 专家模式存储键 = 'moranjianghu.plugins.expert.v1';
export const 默认每日额度 = 20;
export const 沙箱CSP = "default-src 'none'; connect-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-src 'none'; form-action 'none'; base-uri 'none'";

const 权限白名单: readonly 插件权限[] = [
  'generate',
  'variables',
  'events',
  'ui',
  'request.transform',
  'request.system',
];
const 角色白名单: readonly 插件消息['role'][] = ['system', 'user', 'assistant', 'tool'];
const 内存存储 = new Map<string, string>();

function 是对象(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function 读取原始存储(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const value = localStorage.getItem(key);
      if (value !== null) {
        内存存储.set(key, value);
        return value;
      }
    }
  } catch {
    // 隐私模式、SSR 或存储被禁用时使用内存回退。
  }
  return 内存存储.get(key) ?? null;
}

function 写入原始存储(key: string, value: string): void {
  内存存储.set(key, value);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // 内存副本仍然可用。
  }
}

function 文本字节长度(text: string): number {
  return new TextEncoder().encode(text).length;
}

function FNV哈希(code: string): string {
  let hash = 0x811c9dc5;
  const bytes = new TextEncoder().encode(code);
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export async function 计算代码哈希(code: string): Promise<string> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (subtle) {
      const digest = await subtle.digest('SHA-256', new TextEncoder().encode(code));
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // SubtleCrypto 不可用或执行失败时回退。
  }
  return FNV哈希(code);
}

export function 解析插件清单(
  code: string,
  fallbackName?: string,
): { name: string; version: string; permissions: 插件权限[] } {
  let name = '';
  let version = '';
  const permissions = new Set<插件权限>();
  const lines = code.split(/\r?\n/).slice(0, 100);

  for (const line of lines) {
    const trimmed = line.trim();
    const 是注释行 =
      trimmed === '' ||
      trimmed.startsWith('//') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith('*/');
    if (!是注释行) break;

    const nameMatch = trimmed.match(/@name\s+(.+?)(?:\s*\*\/)?\s*$/);
    if (nameMatch) name = nameMatch[1].trim();

    const versionMatch = trimmed.match(/@version\s+(.+?)(?:\s*\*\/)?\s*$/);
    if (versionMatch) version = versionMatch[1].trim();

    const permissionMatch = trimmed.match(/@permission\s+(.+?)(?:\s*\*\/)?\s*$/);
    if (permissionMatch) {
      for (const permission of permissionMatch[1].split(/[\s,，]+/)) {
        if ((权限白名单 as readonly string[]).includes(permission)) {
          permissions.add(permission as 插件权限);
        }
      }
    }
  }

  return {
    name: name || fallbackName || '未命名插件',
    version: version || '0.0.0',
    permissions: Array.from(permissions),
  };
}

function 解析插件条目(value: unknown): 插件条目 | null {
  if (!是对象(value)) return null;
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.version !== 'string' ||
    (value.mode !== 'safe' && value.mode !== 'expert') ||
    typeof value.code !== 'string' ||
    typeof value.hash !== 'string' ||
    typeof value.enabled !== 'boolean' ||
    !Array.isArray(value.permissions) ||
    typeof value.createdAt !== 'number' ||
    !Number.isFinite(value.createdAt)
  ) {
    return null;
  }

  const permissions = Array.from(
    new Set(
      value.permissions.filter((item): item is 插件权限 =>
        (权限白名单 as readonly string[]).includes(typeof item === 'string' ? item : ''),
      ),
    ),
  );
  const quotaPerDay =
    typeof value.quotaPerDay === 'number' && Number.isFinite(value.quotaPerDay) && value.quotaPerDay >= 0
      ? Math.floor(value.quotaPerDay)
      : 默认每日额度;

  return {
    id: value.id,
    name: value.name,
    version: value.version,
    mode: value.mode,
    code: value.code,
    hash: value.hash,
    enabled: value.enabled,
    permissions,
    quotaPerDay,
    createdAt: value.createdAt,
  };
}

export function 读取插件列表(): 插件条目[] {
  try {
    const raw = 读取原始存储(插件存储键);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(解析插件条目)
      .filter((entry): entry is 插件条目 => entry !== null);
  } catch {
    return [];
  }
}

export function 保存插件列表(list: 插件条目[]): void {
  写入原始存储(插件存储键, JSON.stringify(list));
}

export function 读取专家模式(): boolean {
  return 读取原始存储(专家模式存储键) === 'true';
}

export function 保存专家模式(on: boolean): void {
  写入原始存储(专家模式存储键, on ? 'true' : 'false');
}

export function 读取插件变量(pluginId: string): Record<string, unknown> {
  try {
    const raw = 读取原始存储(`moranjianghu.plugins.vars.${pluginId}`);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return 是对象(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function 写入插件变量(pluginId: string, vars: Record<string, unknown>): void {
  const raw = JSON.stringify(vars);
  if (文本字节长度(raw) > 64 * 1024) {
    throw new Error('插件变量超过64KB大小上限');
  }
  写入原始存储(`moranjianghu.plugins.vars.${pluginId}`, raw);
}

function 本地日期(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function 读取额度记录(pluginId: string): { date: string; count: number } {
  const today = 本地日期();
  try {
    const raw = 读取原始存储(`moranjianghu.plugins.quota.${pluginId}`);
    if (!raw) return { date: today, count: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (
      是对象(parsed) &&
      parsed.date === today &&
      typeof parsed.count === 'number' &&
      Number.isFinite(parsed.count) &&
      parsed.count >= 0
    ) {
      return { date: today, count: Math.floor(parsed.count) };
    }
  } catch {
    // 损坏的额度记录按当日零用量处理。
  }
  return { date: today, count: 0 };
}

export function 检查并消耗额度(pluginId: string, quotaPerDay: number): boolean {
  const record = 读取额度记录(pluginId);
  const quota = Number.isFinite(quotaPerDay) ? Math.max(0, Math.floor(quotaPerDay)) : 0;
  if (record.count >= quota) return false;
  record.count += 1;
  写入原始存储(`moranjianghu.plugins.quota.${pluginId}`, JSON.stringify(record));
  return true;
}

export function 读取今日额度用量(pluginId: string): number {
  return 读取额度记录(pluginId).count;
}

function 校验消息(value: unknown): 插件消息 {
  if (!是对象(value) || typeof value.role !== 'string' || !(角色白名单 as readonly string[]).includes(value.role)) {
    throw new Error('消息角色非法');
  }
  if (typeof value.content !== 'string') {
    throw new Error('消息content必须是字符串');
  }
  if (value.content.length > 20000) {
    throw new Error('单条消息content不能超过20000字');
  }
  return { ...value, role: value.role, content: value.content } as 插件消息;
}

export function 应用消息补丁(
  messages: 插件消息[],
  ops: unknown,
  opts: { allowSystem: boolean; maxOps?: number; maxCharsDelta?: number } = { allowSystem: false },
): 插件消息[] {
  if (!Array.isArray(ops)) throw new Error('补丁ops必须是数组');
  const maxOps = Math.min(50, Math.max(0, opts.maxOps ?? 50));
  if (ops.length > maxOps) throw new Error(`补丁操作数量不能超过${maxOps}`);
  const maxCharsDelta = Math.max(0, opts.maxCharsDelta ?? 20000);
  const result = messages.map((message) => ({ ...message }));
  let 字符增量绝对值 = 0;

  function 记录字符变化(oldLength: number, newLength: number): void {
    字符增量绝对值 += Math.abs(newLength - oldLength);
    if (字符增量绝对值 > maxCharsDelta) {
      throw new Error('补丁总字符变化超过上限');
    }
  }

  for (const rawOp of ops) {
    if (!是对象(rawOp) || typeof rawOp.op !== 'string' || typeof rawOp.path !== 'string') {
      throw new Error('补丁操作格式非法');
    }
    const op = rawOp.op;
    const path = rawOp.path;
    if (op !== 'add' && op !== 'replace' && op !== 'remove') {
      throw new Error('补丁操作类型非法');
    }

    if (path === '/messages/-') {
      if (op !== 'add') throw new Error('追加路径只允许add操作');
      const message = 校验消息(rawOp.value);
      if (!opts.allowSystem && message.role === 'system') {
        throw new Error('当前权限不允许新增system消息');
      }
      记录字符变化(0, message.content.length);
      result.push(message);
      continue;
    }

    const match = path.match(/^\/messages\/(\d+)(?:\/(content|role))?$/);
    if (!match) throw new Error('补丁path不在允许范围内');
    const index = Number(match[1]);
    const field = match[2];

    if (!field) {
      if (op === 'add') {
        if (index > result.length) throw new Error('补丁消息索引越界');
        const message = 校验消息(rawOp.value);
        if (!opts.allowSystem && message.role === 'system') {
          throw new Error('当前权限不允许新增system消息');
        }
        记录字符变化(0, message.content.length);
        result.splice(index, 0, message);
      } else if (op === 'replace') {
        if (index >= result.length) throw new Error('补丁消息索引越界');
        const message = 校验消息(rawOp.value);
        if (!opts.allowSystem && message.role === 'system' && result[index].role !== 'system') {
          throw new Error('当前权限不允许改成system消息');
        }
        记录字符变化(result[index].content.length, message.content.length);
        result[index] = message;
      } else {
        if (index >= result.length) throw new Error('补丁消息索引越界');
        if (result.length <= 1) throw new Error('不允许删除全部消息');
        记录字符变化(result[index].content.length, 0);
        result.splice(index, 1);
      }
      continue;
    }

    if (op === 'remove') throw new Error('不允许单独删除消息字段');
    if (index >= result.length) throw new Error('补丁消息索引越界');
    const current = result[index];

    if (field === 'content') {
      if (typeof rawOp.value !== 'string') throw new Error('content补丁值必须是字符串');
      if (rawOp.value.length > 20000) throw new Error('单条消息content不能超过20000字');
      记录字符变化(current.content.length, rawOp.value.length);
      result[index] = { ...current, content: rawOp.value };
    } else {
      if (typeof rawOp.value !== 'string' || !(角色白名单 as readonly string[]).includes(rawOp.value)) {
        throw new Error('role补丁值非法');
      }
      if (!opts.allowSystem && rawOp.value === 'system' && current.role !== 'system') {
        throw new Error('当前权限不允许改成system消息');
      }
      result[index] = { ...current, role: rawOp.value as 插件消息['role'] };
    }
  }

  if (result.length === 0) throw new Error('消息数组不能为空');
  return result;
}

const RPC方法白名单 = [
  'generateRaw',
  'getVariables',
  'setVariables',
  'subscribe',
  'mountUI',
  'registerRequestTransform',
  'log',
] as const;

export function 校验插件RPC(
  data: unknown,
): { id: string; method: string; params: Record<string, unknown> } | null {
  if (!是对象(data) || data.type !== 'moran-plugin-rpc') return null;
  if (typeof data.id !== 'string' || data.id.length === 0 || data.id.length > 64) return null;
  if (typeof data.method !== 'string' || !(RPC方法白名单 as readonly string[]).includes(data.method)) return null;
  const params = data.params === undefined ? {} : data.params;
  if (!是对象(params)) return null;
  try {
    const serialized = JSON.stringify({ id: data.id, method: data.method, params });
    if (serialized.length > 100000) return null;
  } catch {
    return null;
  }
  return { id: data.id, method: data.method, params };
}

function 创建沙箱垫片(): string {
  return [
    '(function(){',
    '"use strict";',
    'var 序号=0;',
    'var 待处理=Object.create(null);',
    'var 订阅表=Object.create(null);',
    'var 改写回调=null;',
    'function 发送(method,params){',
    '  return new Promise(function(resolve,reject){',
    '    var id=String(Date.now())+"-"+String(++序号);',
    '    待处理[id]={resolve:resolve,reject:reject};',
    '    window.parent.postMessage({type:"moran-plugin-rpc",id:id,method:method,params:params||{}},"*");',
    '  });',
    '}',
    'function 订阅(event,cb){',
    '  if(!订阅表[event])订阅表[event]=[];',
    '  订阅表[event].push(cb);',
    '  var 已注销=false;',
    '  function 注销(){',
    '    if(已注销)return;',
    '    已注销=true;',
    '    var list=订阅表[event]||[];',
    '    var index=list.indexOf(cb);',
    '    if(index>=0)list.splice(index,1);',
    '  }',
    '  return 发送("subscribe",{event:event}).then(function(){return 注销;});',
    '}',
    'window.MoranPlugin={',
    '  generateRaw:function(params){return 发送("generateRaw",params||{});},',
    '  getVariables:function(){return 发送("getVariables",{});},',
    '  setVariables:function(vars){return 发送("setVariables",{vars:vars});},',
    '  subscribe:订阅,',
    '  mountUI:function(panel){return 发送("mountUI",{panel:panel});},',
    '  registerRequestTransform:function(cb){',
    '    改写回调=cb;',
    '    return 发送("registerRequestTransform",{});',
    '  },',
    '  log:function(){return 发送("log",{args:Array.prototype.slice.call(arguments)});}',
    '};',
    'window.TavernHelper={generateRaw:window.MoranPlugin.generateRaw};',
    'window.addEventListener("message",function(e){',
    '  var data=e.data;',
    '  if(!data||typeof data!=="object")return;',
    '  if(data.type==="moran-plugin-rpc-result"){',
    '    var pending=待处理[data.id];',
    '    if(!pending)return;',
    '    delete 待处理[data.id];',
    '    if(data.ok)pending.resolve(data.result);',
    '    else pending.reject(new Error(typeof data.error==="string"?data.error:"插件RPC调用失败"));',
    '    return;',
    '  }',
    '  if(data.type==="moran-plugin-event"){',
    '    var callbacks=(订阅表[data.event]||[]).slice();',
    '    for(var i=0;i<callbacks.length;i++){',
    '      try{callbacks[i](data.payload);}catch(忽略){}',
    '    }',
    '    return;',
    '  }',
    '  if(data.type==="moran-plugin-transform"){',
    '    Promise.resolve().then(function(){',
    '      if(!改写回调)throw new Error("未注册请求改写器");',
    '      return 改写回调(data.messages,data.kind);',
    '    }).then(function(ops){',
    '      window.parent.postMessage({type:"moran-plugin-transform-result",id:data.id,ops:ops||[]},"*");',
    '    }).catch(function(){',
    '      window.parent.postMessage({type:"moran-plugin-transform-result",id:data.id,ops:[]},"*");',
    '    });',
    '  }',
    '});',
    '})();',
  ].join('\n');
}

export function 生成沙箱插件文档(code: string): string {
  const escapedCode = code.replace(/<\/script/gi, '<\\/script');
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${沙箱CSP}">`,
    '<title>墨色江湖插件沙箱</title>',
    `<script>${创建沙箱垫片()}</script>`,
    '</head>',
    '<body>',
    `<script>${escapedCode}</script>`,
    '</body>',
    '</html>',
  ].join('\n');
}

interface 改写器记录 {
  handler: 改写处理器;
  allowSystem: boolean;
  priority: number;
  order: number;
}

const 请求改写器 = new Map<string, 改写器记录>();
let 改写器序号 = 0;

export function 注册请求改写器(
  pluginId: string,
  handler: 改写处理器,
  opts: { allowSystem: boolean; priority?: number } = { allowSystem: false },
): () => void {
  const record: 改写器记录 = {
    handler,
    allowSystem: opts.allowSystem,
    priority: opts.priority ?? 0,
    order: ++改写器序号,
  };
  请求改写器.set(pluginId, record);
  return () => {
    if (请求改写器.get(pluginId) === record) 请求改写器.delete(pluginId);
  };
}

export async function 应用请求改写钩子(
  kind: string,
  messages: 插件消息[],
): Promise<插件消息[]> {
  if (请求改写器.size === 0) return messages;
  const records = Array.from(请求改写器.values()).sort(
    (a, b) => a.priority - b.priority || a.order - b.order,
  );
  let current = messages;

  for (const record of records) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('插件请求改写超时')), 3000);
      });
      const ops = await Promise.race([
        Promise.resolve().then(() => record.handler(kind, current)),
        timeout,
      ]);
      if (ops !== null) {
        current = 应用消息补丁(current, ops, { allowSystem: record.allowSystem });
      }
    } catch {
      // 单个插件失败、超时或补丁非法时保留当前消息并继续。
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  return current;
}

export function 已注册改写器数量(): number {
  return 请求改写器.size;
}

const 插件事件表 = new Map<string, Set<(payload: unknown) => void>>();

export function 订阅插件事件(event: string, cb: (payload: unknown) => void): () => void {
  let callbacks = 插件事件表.get(event);
  if (!callbacks) {
    callbacks = new Set();
    插件事件表.set(event, callbacks);
  }
  callbacks.add(cb);
  return () => {
    callbacks?.delete(cb);
    if (callbacks?.size === 0) 插件事件表.delete(event);
  };
}

export function 广播插件事件(event: string, payload?: unknown): void {
  const callbacks = 插件事件表.get(event);
  if (!callbacks) return;
  for (const cb of Array.from(callbacks)) {
    try {
      cb(payload);
    } catch {
      // 事件订阅者互不影响。
    }
  }
  const wildcard = 插件事件表.get('*');
  if (wildcard && event !== '*') {
    for (const cb of Array.from(wildcard)) {
      try { cb({ event, payload }); } catch { /* 忽略 */ }
    }
  }
}

export function 校验专家确认(input: string): boolean {
  return input.trim() === 专家确认短语;
}