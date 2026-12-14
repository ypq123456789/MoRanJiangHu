import { inspectVariableCommandBlock } from '../../services/ai/variableCommandBlock';
import { recordDiagnosticLogText } from '../../services/diagnosticLog';
import { getVariableValidationLoggingEnabled } from '../../services/diagnosticLogPreferences';

/** 校验诊断不依赖日志成功，也不将上游完整响应挂到会进入控制台的 Error 上。 */
export const 记录变量校验失败 = (阶段: string, 描述: string, 原始响应?: string): void => {
    try {
        if (!getVariableValidationLoggingEnabled()) return;
        const block = typeof 原始响应 === 'string' ? inspectVariableCommandBlock(原始响应) : undefined;
        // 未闭合容错恢复的内容可能是截断残片，不进诊断日志。
        recordDiagnosticLogText('warn', `${阶段}：变量校验失败`, block?.kind === 'complete' && !block.recoveredUnclosed
            ? `${描述}\nAI 原始 <命令> 内容：\n${block.content}` : 描述);
    } catch {
        // 禁用存储或日志故障不能改变校验结果、重试策略或弹窗选择。
    }
};
