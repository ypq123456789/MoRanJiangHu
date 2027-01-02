// utils/tavernMacroEngine.ts
export interface 酒馆宏上下文 {
  user?: string;
  char?: string;
  input?: string;
  lastUserMessage?: string;
  lastCharMessage?: string;
  lastChatMessage?: string;
  cot?: string;
  format?: string;
  scenario?: string;
  personality?: string;
  description?: string;
  persona?: string;
  now?: Date;
  random?: () => number;
}

const 上下文键映射: Record<string, keyof 酒馆宏上下文> = {
  user: 'user',
  char: 'char',
  input: 'input',
  lastusermessage: 'lastUserMessage',
  lastcharmessage: 'lastCharMessage',
  lastchatmessage: 'lastChatMessage',
  cot: 'cot',
  format: 'format',
  格式: 'format',
  scenario: 'scenario',
  personality: 'personality',
  description: 'description',
  persona: 'persona',
};

export const 支持的酒馆宏: ReadonlySet<string> = new Set<string>([
  'setvar', 'getvar', 'addvar', 'incvar', 'decvar',
  'random', 'pick', 'roll',
  'trim', '//', 'newline', 'space', 'noop',
  'reverse', 'upper', 'lower', 'len',
  'date', 'time', 'datetime', 'isotime', 'weekday',
  'user', 'char', 'input', 'lastusermessage', 'lastcharmessage', 'lastchatmessage',
  'cot', 'format', '格式', 'scenario', 'personality', 'description', 'persona',
]);

const 最大深度 = 16;
const 最大迭代 = 100000;

function 填充两位(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

export class 酒馆宏引擎 {
  变量表: Map<string, string> = new Map();
  未支持宏: Set<string> = new Set();
  private ctx: 酒馆宏上下文;
  private rng: () => number;
  private 求值栈: Set<string> = new Set();

  constructor(ctx?: 酒馆宏上下文) {
    this.ctx = ctx ?? {};
    this.rng = this.ctx.random ?? Math.random;
  }

  求值(content: string): string {
    if (!content) return '';
    return this.求值文本(content, 0);
  }

  private 求值文本(text: string, 深度: number): string {
    if (深度 > 最大深度) return text;
    let out = '';
    let i = 0;
    let 迭代 = 0;
    const n = text.length;
    while (i < n) {
      if (++迭代 > 最大迭代) { out += text.slice(i); break; }
      const 开 = text.indexOf('{{', i);
      if (开 < 0) { out += text.slice(i); break; }
      out += text.slice(i, 开);
      const 关 = 寻找配对(text, 开);
      if (关 < 0) { out += text.slice(开); break; }
      const 内 = text.slice(开 + 2, 关);
      out += this.求值宏(内, 深度);
      i = 关 + 2;
    }
    return out.replace(/\s*\u0001TRIM\u0001\s*/g, '');
  }

  private 求值宏(内: string, 深度: number): string {
    const 首冒 = 内.indexOf(':');
    let 名: string;
    let 体 = '';
    if (首冒 < 0) {
      名 = 内;
    } else {
      名 = 内.slice(0, 首冒);
      体 = 内.slice(首冒);
    }
    const 名小 = 名.trim().toLowerCase();
    // {{//comment}} 注释
    if (名小.startsWith('//')) return '';
    switch (名小) {
      case 'setvar': {
        const 参数 = 切分前两个(体);
        if (!参数) { this.未支持宏.add('setvar'); return ''; }
        const [键, 值] = 参数;
        this.变量表.set(键, this.求值文本(值 ?? '', 深度 + 1));
        return '';
      }
      case 'getvar': {
        const 键 = this.求值文本(去首分隔符(体), 深度 + 1).trim();
        if (!this.变量表.has(键)) return '';
        if (this.求值栈.has(键)) return '';
        this.求值栈.add(键);
        try {
          return this.求值文本(this.变量表.get(键)!, 深度 + 1);
        } finally {
          this.求值栈.delete(键);
        }
      }
      case 'addvar': {
        const 参数 = 切分前两个(体);
        if (!参数) { this.未支持宏.add('addvar'); return ''; }
        const [键, 值原] = 参数;
        const 值 = this.求值文本(值原 ?? '', 深度 + 1);
        const 现 = this.变量表.get(键) ?? '';
        const 现数 = Number(现);
        const 值数 = Number(值);
        if (现 !== '' && !Number.isNaN(现数) && !Number.isNaN(值数) && 值 !== '') {
          this.变量表.set(键, String(现数 + 值数));
        } else {
          this.变量表.set(键, 现 + 值);
        }
        return '';
      }
      case 'incvar':
      case 'decvar': {
        const 键 = this.求值文本(去首分隔符(体), 深度 + 1).trim();
        const 现 = Number(this.变量表.get(键) ?? '0');
        const 增 = 名小 === 'incvar' ? 1 : -1;
        const 新 = (Number.isNaN(现) ? 0 : 现) + 增;
        this.变量表.set(键, String(新));
        return String(新);
      }
      case 'random':
      case 'pick': {
        const 原文 = 去首分隔符(体);
        const 选项 = 分割顶层逗号(原文).map(s => this.求值文本(s, 深度 + 1));
        if (选项.length === 0) return '';
        return 选项[Math.floor(this.rng() * 选项.length)] ?? '';
      }
      case 'roll': {
        const 结果 = 解析骰子(去首分隔符(体).trim(), this.rng);
        if (结果 === null) { this.未支持宏.add('roll'); return ''; }
        return String(结果);
      }
      case 'trim': return '\u0001TRIM\u0001';
      case 'newline': return '\n';
      case 'space': return ' ';
      case 'noop': return '';
      case 'reverse': return this.求值文本(去首分隔符(体), 深度 + 1).split('').reverse().join('');
      case 'upper': return this.求值文本(去首分隔符(体), 深度 + 1).toUpperCase();
      case 'lower': return this.求值文本(去首分隔符(体), 深度 + 1).toLowerCase();
      case 'len': return String(this.求值文本(去首分隔符(体), 深度 + 1).length);
      case 'date': {
        const d = this.当前时间();
        return `${d.getFullYear()}-${填充两位(d.getMonth() + 1)}-${填充两位(d.getDate())}`;
      }
      case 'time': {
        const d = this.当前时间();
        return `${填充两位(d.getHours())}:${填充两位(d.getMinutes())}`;
      }
      case 'datetime': {
        const d = this.当前时间();
        return `${d.getFullYear()}-${填充两位(d.getMonth() + 1)}-${填充两位(d.getDate())} ${填充两位(d.getHours())}:${填充两位(d.getMinutes())}`;
      }
      case 'isotime': return this.当前时间().toISOString();
      case 'weekday': {
        return '星期' + ['日', '一', '二', '三', '四', '五', '六'][this.当前时间().getDay()];
      }
      default: {
        const 映射键 = 上下文键映射[名小];
        if (映射键) {
          const 值 = this.ctx[映射键];
          return 值 === undefined || 值 === null ? '' : String(值);
        }
        this.未支持宏.add(名小);
        return '';
      }
    }
  }

  private 当前时间(): Date {
    return this.ctx.now instanceof Date ? this.ctx.now : new Date();
  }
}

function 寻找配对(text: string, 开: number): number {
  let 深 = 0;
  for (let i = 开; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { 深++; i++; }
    else if (text[i] === '}' && text[i + 1] === '}') { 深--; i++; if (深 === 0) return i - 1; }
  }
  return -1;
}

function 去首分隔符(体: string): string {
  if (体.startsWith('::')) return 体.slice(2);
  if (体.startsWith(':')) return 体.slice(1);
  return 体;
}

function 切分前两个(体: string): [string, string] | null {
  if (!体.includes(':')) return null;
  const 内容 = 去首分隔符(体);
  const idx = 内容.indexOf(':');
  if (idx < 0) return [内容.trim(), ''];
  const 长 = 内容.startsWith('::', idx) ? 2 : 1;
  return [内容.slice(0, idx).trim(), 内容.slice(idx + 长)];
}

function 分割顶层逗号(s: string): string[] {
  const 结果: string[] = [];
  let 深 = 0;
  let 当前 = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{' && s[i + 1] === '{') { 深++; 当前 += '{{'; i++; continue; }
    if (c === '}' && s[i + 1] === '}') { 深--; 当前 += '}}'; i++; continue; }
    if (c === ',' && 深 === 0) { 结果.push(当前); 当前 = ''; continue; }
    当前 += c;
  }
  if (当前 !== '' || 结果.length > 0) 结果.push(当前);
  return 结果;
}

function 解析骰子(式: string, rng: () => number = Math.random): number | null {
  if (!式) return null;
  const 归一 = 式.replace(/\s+/g, '').toLowerCase();
  const m = /^(\d*)d(\d+)([+-]\d+)?$/.exec(归一);
  if (!m) return null;
  const 次数 = m[1] ? parseInt(m[1], 10) : 1;
  const 面 = parseInt(m[2], 10);
  if (次数 < 1 || 次数 > 1000 || 面 < 1 || 面 > 100000) return null;
  let 总 = 0;
  for (let i = 0; i < 次数; i++) 总 += 1 + Math.floor(rng() * 面);
  if (m[3]) 总 += parseInt(m[3], 10);
  return 总;
}

export const 扫描未支持宏 = (texts: string[]): string[] => {
  const 引擎 = new 酒馆宏引擎({});
  for (const t of texts) 引擎.求值(t ?? '');
  return [...引擎.未支持宏].sort();
};

export const 构建预设兼容诊断 = (params: {
  prompts: { content?: string }[];
  extensions?: Record<string, unknown> | null;
  已跳过正则数?: number;
}): { 未支持宏: string[]; 助手脚本数: number; 助手变量数: number; 已跳过正则数: number; 说明: string[] } => {
  const 未支持宏 = 扫描未支持宏((params.prompts ?? []).map(p => p.content ?? ''));
  let 脚本数 = 0;
  let 变量数 = 0;
  const 助手 = (params.extensions as any)?.tavern_helper;
  if (助手) {
    脚本数 = 计数(助手.scripts);
    变量数 = 计数(助手.variables);
  }
  const 已跳过正则数 = params.已跳过正则数 ?? 0;
  const 说明: string[] = [];
  if (未支持宏.length > 0) 说明.push(`预设包含 ${未支持宏.length} 个未支持的宏：${未支持宏.join('、')}`);
  if (脚本数 > 0) 说明.push(`酒馆助手脚本 ${脚本数} 个未执行`);
  if (变量数 > 0) 说明.push(`酒馆助手变量 ${变量数} 个未注入`);
  if (已跳过正则数 > 0) 说明.push(`已跳过正则 ${已跳过正则数} 条`);
  if (说明.length === 0) 说明.push('预设宏兼容性检查通过');
  return { 未支持宏, 助手脚本数: 脚本数, 助手变量数: 变量数, 已跳过正则数, 说明 };
};

function 计数(v: unknown): number {
  if (Array.isArray(v)) return v.length;
  if (v && typeof v === 'object') return Object.keys(v as object).length;
  return 0;
}

export default 酒馆宏引擎;
