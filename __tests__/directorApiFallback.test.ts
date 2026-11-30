import { describe, expect, it } from 'vitest';
import { 创建接口配置模板, 获取导演推演接口配置, 规范化接口设置 } from '../utils/apiConfig';

const 构建接口设置 = (功能模型占位: Record<string, unknown>) => 规范化接口设置({
    activeConfigId: 'api_main',
    功能模型占位,
    configs: [
        {
            ...创建接口配置模板('openai_compatible'),
            id: 'api_main',
            名称: '主剧情渠道',
            model: 'main-model'
        },
        {
            ...创建接口配置模板('openai_compatible'),
            id: 'api_planning',
            名称: '规划分析渠道',
            model: 'planning-model'
        }
    ]
}) as any;

describe('获取导演推演接口配置 回落链', () => {
    it('开启导演独立模型时使用导演专属配置', () => {
        const settings = 构建接口设置({
            导演推演独立模型开关: true,
            导演推演使用模型: 'director-model',
            导演推演API地址: 'https://director.example/v1',
            导演推演API密钥: 'director-key'
        });
        const api = 获取导演推演接口配置(settings);
        expect(api).toBeTruthy();
        expect(api?.model).toBe('director-model');
        expect(api?.baseUrl).toBe('https://director.example/v1');
        expect(api?.apiKey).toBe('director-key');
    });

    it('未开启导演独立模型时优先回落规划分析接口，不再直接用主剧情', () => {
        // 存量用户：规划分析独立模型已配置（开关+模型），导演未单独配置。
        const settings = 构建接口设置({
            规划分析独立模型开关: true,
            规划分析使用模型: 'planning-model',
            规划分析API地址: 'https://planning.example/v1',
            规划分析API密钥: 'planning-key'
        });
        const api = 获取导演推演接口配置(settings);
        expect(api).toBeTruthy();
        expect(api?.model).toBe('planning-model');
        expect(api?.baseUrl).toBe('https://planning.example/v1');
    });

    it('规划分析不可用时回落主剧情接口', () => {
        const settings = 构建接口设置({});
        const api = 获取导演推演接口配置(settings);
        expect(api).toBeTruthy();
        expect(api?.model).toBe('main-model');
    });
});
