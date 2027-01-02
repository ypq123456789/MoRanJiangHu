import { describe, it, expect } from 'vitest';
import {
  应用消息补丁,
  校验插件RPC,
  生成沙箱插件文档,
  解析插件清单,
  校验专家确认,
  专家确认短语,
  注册请求改写器,
  应用请求改写钩子,
  已注册改写器数量,
  检查并消耗额度,
  读取今日额度用量,
  计算代码哈希,
} from '../utils/pluginHost';

describe('应用消息补丁', () => {
  it('replace content 正常生效且不修改原数组', () => {
    const original = {
      apiKey: 'secret',
      messages: [
        { role: 'user', content: '原文' },
        { role: 'assistant', content: '回复' },
      ],
    };
    const snapshot = JSON.parse(JSON.stringify(original));

    const result = 应用消息补丁(original.messages, [
      {
        op: 'replace',
        path: '/messages/0/content',
        value: '新内容',
      },
    ]);

    expect(result[0].content).toBe('新内容');
    expect(result[1]).toEqual(original.messages[1]);
    expect(original).toEqual(snapshot);
    expect(result).not.toBe(original.messages);
  });

  it('add /messages/- 追加 user 消息', () => {
    const original = {
      messages: [{ role: 'assistant', content: '已有消息' }],
    };

    const result = 应用消息补丁(original.messages, [
      {
        op: 'add',
        path: '/messages/-',
        value: { role: 'user', content: '追加消息' },
      },
    ]);

    expect(result).toHaveLength(2);
    expect(result[1]).toEqual({
      role: 'user',
      content: '追加消息',
    });
    expect(original.messages).toHaveLength(1);
  });

  it('allowSystem=false 时拒绝新增 system，allowSystem=true 时允许', () => {
    const original = {
      messages: [{ role: 'user', content: '你好' }],
    };
    const ops = [
      {
        op: 'add' as const,
        path: '/messages/-',
        value: { role: 'system', content: '注入指令' },
      },
    ];

    expect(() => 应用消息补丁(original.messages, ops, {allowSystem:false})).toThrow();

    const result = 应用消息补丁(original.messages, ops, {allowSystem:true});
    expect(result[1]).toEqual({
      role: 'system',
      content: '注入指令',
    });
  });

  it('拒绝修改 /apiKey', () => {
    const original = {
      apiKey: 'secret',
      messages: [{ role: 'user', content: '你好' }],
    };

    expect(() =>
      应用消息补丁(original.messages, [
        { op: 'replace', path: '/apiKey', value: 'stolen' },
      ]),
    ).toThrow();
  });

  it('ops 超过 50 条时抛错', () => {
    const original = {
      messages: [{ role: 'user', content: '你好' }],
    };
    const ops = Array.from({ length: 51 }, () => ({
      op: 'replace' as const,
      path: '/messages/0/content',
      value: '内容',
    }));

    expect(() => 应用消息补丁(original.messages, ops)).toThrow();
  });

  it('remove 删除全部消息时抛错', () => {
    const original = {
      messages: [{ role: 'user', content: '唯一消息' }],
    };

    expect(() =>
      应用消息补丁(original.messages, [
        { op: 'remove', path: '/messages/0' },
      ]),
    ).toThrow();
  });

  it('content 超过 20000 字符时抛错', () => {
    const original = {
      messages: [{ role: 'user', content: '你好' }],
    };

    expect(() =>
      应用消息补丁(original.messages, [
        {
          op: 'replace',
          path: '/messages/0/content',
          value: 'x'.repeat(20001),
        },
      ]),
    ).toThrow();
  });
});

describe('校验插件RPC', () => {
  it('合法 RPC 可以通过校验', () => {
    const message = {
      type: 'moran-plugin-rpc',
      id: 'rpc-1',
      method: 'generateRaw',
      params: { prompt: '你好' },
    };

    expect(校验插件RPC(message)).toMatchObject({id:'rpc-1',method:'generateRaw'});
  });

  it("method 为 eval 时返回 null", () => {
    expect(
      校验插件RPC({
        type: 'moran-plugin-rpc',
        id: 'rpc-2',
        method: 'eval',
        params: {},
      }),
    ).toBeNull();
  });

  it('type 不正确时返回 null', () => {
    expect(
      校验插件RPC({
        type: 'other-rpc',
        id: 'rpc-3',
        method: 'generateRaw',
        params: {},
      }),
    ).toBeNull();
  });

  it('params 超大时返回 null', () => {
    expect(
      校验插件RPC({
        type: 'moran-plugin-rpc',
        id: 'rpc-4',
        method: 'generateRaw',
        params: 'x'.repeat(100001),
      }),
    ).toBeNull();
  });
});

describe('生成沙箱插件文档', () => {
  it("设置 connect-src 'none' 并暴露 MoranPlugin", () => {
    const document = 生成沙箱插件文档('MoranPlugin.register({});');

    expect(document).toContain("connect-src 'none'");
    expect(document).toContain('MoranPlugin');
  });

  it('转义插件代码中的 script 闭合标签', () => {
    const pluginCode = "const closing = '<\/script>';";
    const document = 生成沙箱插件文档(pluginCode);

    expect(document).not.toContain(pluginCode);
    expect(document).toContain('<\\/script>');
    expect(document).not.toContain("const closing = '</script>';");
  });
});

describe('解析插件清单', () => {
  it('读取头部注释并过滤非法权限', () => {
    const manifest = 解析插件清单(`/**
 * @name 示例插件
 * @version 1.2.3
 * @permission generate
 * @permission network
 * @permission filesystem
 */
MoranPlugin.register({});
`);

    expect(manifest.name).toBe('示例插件');
    expect(manifest.version).toBe('1.2.3');
    expect(manifest.permissions).toEqual(['generate']);
  });
});

describe('校验专家确认', () => {
  it('仅全等确认短语时通过', () => {
    expect(校验专家确认(专家确认短语)).toBe(true);
    expect(校验专家确认(`${专家确认短语} `)).toBe(true); // trim 后全等
    expect(校验专家确认('我确认')).toBe(false);
    expect(校验专家确认('')).toBe(false);
  });
});

describe('请求改写钩子', () => {
  it('注册 handler 后应用 replace ops，注销后数量恢复', async () => {
    const before = 已注册改写器数量();
    const unregister = 注册请求改写器('t1', async () => [
      {
        op: 'replace',
        path: '/messages/0/content',
        value: '已被改写',
      },
    ]);

    try {
      expect(已注册改写器数量()).toBe(before + 1);

      const request = {
        messages: [{ role: 'user', content: '原内容' }],
      };
      const result = await 应用请求改写钩子('main', request.messages);

      expect(result[0].content).toBe('已被改写');
      expect(request.messages[0].content).toBe('原内容');
    } finally {
      unregister();
    }

    expect(已注册改写器数量()).toBe(before);
  });

  it('handler 抛错时原样返回且不向外抛错', async () => {
    const before = 已注册改写器数量();
    const unregister = 注册请求改写器('t2', async () => { throw new Error('插件故障'); }, {allowSystem:false});
    const request = {
      messages: [{ role: 'user', content: '保持不变' }],
    };

    try {
      await expect(应用请求改写钩子('main', request.messages)).resolves.toEqual(request.messages);
    } finally {
      unregister();
    }

    expect(已注册改写器数量()).toBe(before);
  });

  it('handler 新增 system 且 allowSystem=false 时原样返回', async () => {
    const before = 已注册改写器数量();
    const unregister = 注册请求改写器('t1', async () => [
      {
        op: 'add',
        path: '/messages/-',
        value: { role: 'system', content: '恶意系统提示' },
      },
    ]);
    const request = {
      messages: [{ role: 'user', content: '普通请求' }],
    };

    try {
      const result = await 应用请求改写钩子('main', request.messages);
      expect(result).toEqual(request.messages);
      expect(result).toHaveLength(1);
    } finally {
      unregister();
    }

    expect(已注册改写器数量()).toBe(before);
  });
});

describe('插件额度', () => {
  it('quota=2 时前两次成功、第三次失败且用量为 2', () => {
    const pluginId = `red-team-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}`;

    expect(读取今日额度用量(pluginId)).toBe(0);
    expect(检查并消耗额度(pluginId, 2)).toBe(true);
    expect(检查并消耗额度(pluginId, 2)).toBe(true);
    expect(检查并消耗额度(pluginId, 2)).toBe(false);
    expect(读取今日额度用量(pluginId)).toBe(2);
  });
});

describe('计算代码哈希', () => {
  it('同代码哈希相同，不同代码哈希不同', async () => {
    const code = 'MoranPlugin.register({ name: "demo" });';

    expect(await 计算代码哈希(code)).toBe(await 计算代码哈希(code));
    expect(await 计算代码哈希(code)).not.toBe(
      await 计算代码哈希(`${code}\n// changed`),
    );
  });
});