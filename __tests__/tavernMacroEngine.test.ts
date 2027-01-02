import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import TavernMacroEngine, {
  支持的酒馆宏 as SUPPORTED_MACROS,
  扫描未支持宏,
  构建预设兼容诊断,
} from '../utils/tavernMacroEngine';

function makeCtx(over = {}) {
  return {
    user: 'Alice',
    char: 'Bob',
    input: 'hello world',
    lastUserMessage: 'hi there',
    now: new Date('2024-01-02T03:04:05Z'),
    random: () => 0,
    ...over,
  };
}

describe('TavernMacroEngine', () => {
  it('setvar/getvar 跨调用保持', () => {
    const e = new TavernMacroEngine(makeCtx());
    expect(e.求值('{{setvar::name::Rin}}')).toBe('');
    expect(e.求值('{{getvar::name}}')).toBe('Rin');
  });

  it('嵌套 setvar random', () => {
    const e = new TavernMacroEngine(makeCtx({ random: () => 0 }));
    e.求值('{{setvar::pick::{{random::a,b,c}}}}');
    expect(e.求值('{{getvar::pick}}')).toBe('a');
  });

  it('getvar 嵌套键', () => {
    const e = new TavernMacroEngine(makeCtx());
    e.求值('{{setvar::k::name}}{{setvar::name::deep}}');
    expect(e.求值('{{getvar::{{getvar::k}}}}')).toBe('deep');
  });

  it('addvar 数字与字符串', () => {
    const e = new TavernMacroEngine(makeCtx());
    e.变量表.set('n', '1');
    e.求值('{{addvar::n::2}}');
    expect(e.变量表.get('n')).toBe('3');
    e.变量表.set('s', 'x');
    e.求值('{{addvar::s::y}}');
    expect(e.变量表.get('s')).toBe('xy');
  });

  it('incvar/decvar', () => {
    const e = new TavernMacroEngine(makeCtx());
    e.变量表.set('n', '5');
    e.求值('{{incvar::n}}');
    expect(e.变量表.get('n')).toBe('6');
    e.求值('{{decvar::n}}');
    expect(e.变量表.get('n')).toBe('5');
  });

  it('random 注入 random:()=>0 选首项', () => {
    const e = new TavernMacroEngine(makeCtx({ random: () => 0 }));
    expect(e.求值('{{random::first,second}}')).toBe('first');
  });

  it('roll 注入 random 得 1d6=1', () => {
    const e = new TavernMacroEngine(makeCtx({ random: () => 0 }));
    expect(e.求值('{{roll::1d6}}')).toBe('1');
  });

  it('trim 去空白', () => {
    const e = new TavernMacroEngine(makeCtx());
    expect(e.求值('a  \n{{trim}}\n  b')).toBe('ab');
  });

  it('注释被移除', () => {
    const e = new TavernMacroEngine(makeCtx());
    expect(e.求值('a{{// comment}}b')).toBe('ab');
  });

  it('user/char/input/lastUserMessage 大小写变体', () => {
    const e = new TavernMacroEngine(makeCtx());
    expect(e.求值('{{user}}|{{char}}|{{input}}|{{lastUserMessage}}')).toBe(
      'Alice|Bob|hello world|hi there',
    );
    expect(e.求值('{{USER}}|{{Char}}')).toBe('Alice|Bob');
  });

  it('date/time 注入 now', () => {
    const e = new TavernMacroEngine(makeCtx());
    const d = e.求值('{{date}}');
    const t = e.求值('{{time}}');
    expect(d.length).toBeGreaterThan(0);
    expect(t.length).toBeGreaterThan(0);
  });

  it('未支持宏删除并记录', () => {
    const e = new TavernMacroEngine(makeCtx());
    const out = e.求值('a{{nosuchmacro::x}}b');
    expect(out).toBe('ab');
    expect(e.未支持宏.size).toBe(1);
  });

  it('未闭合宏原样保留', () => {
    const e = new TavernMacroEngine(makeCtx());
    expect(e.求值('a{{setvar::x')).toBe('a{{setvar::x');
  });

  it('扫描未支持宏', () => {
    const list = 扫描未支持宏(['{{a1}}', '{{b2}} {{a1}}']);
    expect(list).toContain('a1');
    expect(list).toContain('b2');
  });

  it('构建预设兼容诊断 统计助手脚本与变量', () => {
    const diag = 构建预设兼容诊断({
      prompts: [
        { content: '{{setvar::v::1}}{{getvar::v}}' },
        { content: '{{noopmod::x}}' },
      ],
      extensions: { tavern_helper: { scripts: [{}, {}], variables: { a: 1 } } },
      已跳过正则数: 2,
    });
    expect(diag.已跳过正则数).toBe(2);
    expect(diag.未支持宏).toEqual(['noopmod']);
    expect(diag.助手脚本数).toBe(2);
    expect(diag.助手变量数).toBe(1);
  });

  it('支持的酒馆宏集合非空', () => {
    expect(SUPPORTED_MACROS.size).toBeGreaterThan(0);
  });
});

describe('预设回归', () => {
  const presetFiles = ['izumi-0623.json', 'double-journey-v11.json'];
  for (const f of presetFiles) {
    it(f, () => {
      const p = path.join(process.cwd(), 'public/tavern-presets', f);
      const json = JSON.parse(fs.readFileSync(p, 'utf-8'));
      const e = new TavernMacroEngine(makeCtx());
      const out = json.prompts
        .map((pr: any) => e.求值(pr.content ?? ''))
        .join('\n');
      expect(out).not.toMatch(
        /\{\{\s*(setvar|getvar|addvar|random|roll|trim|lastUserMessage|incvar|decvar)\b/i,
      );
    });
  }
});
describe('消息链宏求值', () => {
  it('自带预设经构建酒馆预设消息链后无已知宏残留', async () => {
    const { 构建酒馆预设消息链 } = await import('../hooks/useGame/promptRuntime');
    const { 规范化酒馆预设 } = await import('../utils/tavernPreset');
    for (const f of ['izumi-0623.json', 'double-journey-v11.json']) {
      const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/tavern-presets', f), 'utf8'));
      const preset = 规范化酒馆预设(raw);
      expect(preset).toBeTruthy();
      expect(preset!.兼容性).toBeTruthy();
      const messages = 构建酒馆预设消息链({
        config: { 启用酒馆预设模式: true, 酒馆预设: preset, 酒馆预设角色ID: 100001 } as any,
        context: {
          shortMemoryContext: '',
          contextPieces: Object.fromEntries(
            ['叙事约束提示词','worldPrompt','地图建筑状态','同人设定摘要','境界体系提示词','otherPrompts','难度设置提示词','叙事人称提示词','字数设置提示词','COT提示词','格式提示词','文风提示词','离场NPC档案','长期记忆','中期记忆','在场NPC档案','剧情安排','女主剧情规划状态','世界状态','环境状态','角色状态','战斗状态','门派状态','任务状态','约定状态'].map((k) => [k, '']),
          ),
        } as any,
        chatHistory: [],
        latestUserInput: '我走进客栈。',
        playerName: '杨培强',
        playerRole: null,
      });
      const all = messages.map((m) => m.content).join('\n');
      expect(all.length).toBeGreaterThan(1000);
      expect(all).not.toMatch(/\{\{\s*(setvar|getvar|addvar|random|roll|trim|lastUserMessage|incvar|decvar)\b/i);
    }
  });
});
