import {
    将导演圣经投影为剧情规划视图,
    type DirectorWorldBible
} from '../../models/directorBible';
import type { 剧情系统结构, 剧情规划结构 } from '../../types';
import { 创建空剧情规划, 规范化剧情状态 } from './storyState';

// 只隐藏由当前导演圣经投影出的调度指令，保留既成事实与经典规划。
// 规划请求可按数组下标写补丁，用空占位保留其与原始状态的下标对应。
export const 构建经典剧情提示词状态 = (
    story: 剧情系统结构,
    plan: 剧情规划结构,
    bible: DirectorWorldBible
) => {
    const projected = 将导演圣经投影为剧情规划视图(
        bible, 规范化剧情状态(), 创建空剧情规划(), undefined, [], [], ''
    );
    const contains = (texts: string[], text: string) => texts.some(item => item.trim() === text.trim());
    const mask = (values: string[], directorValues: string[]) =>
        values.map(value => contains(directorValues, value) ? '' : value);
    const chapter = story.当前章节;
    const directorChapter = projected.story.当前章节;
    const preview = story.下一章预告;
    const directorPreview = projected.story.下一章预告;
    const rule = plan.换章规则;
    const directorRule = projected.storyPlan.换章规则;
    return {
        story: {
            ...story,
            当前章节: {
                ...chapter,
                当前待解问题: mask(chapter.当前待解问题, directorChapter.当前待解问题),
                原著换章条件: mask(chapter.原著换章条件, directorChapter.原著换章条件)
            },
            下一章预告: preview.标题 === directorPreview.标题 && directorPreview.标题
                ? {
                    ...preview,
                    标题: '',
                    大纲: mask(preview.大纲, directorPreview.大纲),
                    进入条件: mask(preview.进入条件, directorPreview.进入条件),
                    风险提示: mask(preview.风险提示, directorPreview.风险提示)
                }
                : preview
        },
        plan: {
            ...plan,
            当前章目标: mask(plan.当前章目标, projected.storyPlan.当前章目标),
            跨章延续事项: plan.跨章延续事项.map(item =>
                projected.storyPlan.跨章延续事项.some(entry => entry.标题 === item.标题) ? null : item),
            待触发事件: plan.待触发事件.map(item =>
                projected.storyPlan.待触发事件.some(entry => entry.事件名 === item.事件名) ? null : item),
            换章规则: {
                ...rule,
                本章完成判定: mask(rule.本章完成判定, directorRule.本章完成判定),
                允许切章条件: mask(rule.允许切章条件, directorRule.允许切章条件),
                禁止切章条件: mask(rule.禁止切章条件, directorRule.禁止切章条件),
                切章后需沉淀内容: mask(rule.切章后需沉淀内容, directorRule.切章后需沉淀内容)
            }
        }
    };
};
