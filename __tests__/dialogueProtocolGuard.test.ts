import { describe, expect, it } from 'vitest';
import { 获取主剧情对白协议缺失信息, 是否对白协议缺失错误 } from '../hooks/useGame/sendWorkflow';

const response = (logs: Array<{ sender: string; text: string }>) => ({ logs } as any);

describe('正文对白协议缺失检测', () => {
    it('整轮对白被写进旁白时判定协议违规', () => {
        // 诊断单实际正文：四段值守弟子的对话全部没有【角色名】标签
        const info = 获取主剧情对白协议缺失信息(response([
            { sender: '旁白', text: '真够晦气的，外门值守的差事本来清闲，偏赶上苍梧山那档子破事，连这破瓦巷的泥沟都要过一遍。' },
            { sender: '旁白', text: '少抱怨几句吧，前些天山里运药的队伍折了那么些人，上头咬定了是幽冥血教的妖人潜进青溪镇。' },
            { sender: '旁白', text: '查妖人用得着把镇子封得跟铁桶似的？执事手里的寻灵盘明明朝着咱们这片老宅晃过几下。' },
            { sender: '旁白', text: '这片穷巷子里住的都是些揭不开锅的散修，你赶紧用神识扫过这几座破院，咱们好去下条街交差歇脚。' }
        ]));
        expect(info).not.toBeNull();
        expect(info!.dialogueLines).toBeGreaterThanOrEqual(2);
        expect(info!.message).toContain('【角色名】');
    });

    it('已经有角色对白行时不判违规', () => {
        const info = 获取主剧情对白协议缺失信息(response([
            { sender: '旁白', text: '夜风掠过巷口，灯笼晃了两下。' },
            { sender: '值守弟子', text: '真够晦气的，偏赶上苍梧山那档子破事。' },
            { sender: '旁白', text: '另一人把灯笼往低处压了压。' },
            { sender: '同伴', text: '少抱怨几句吧，上头咬定了有妖人潜进镇子。' }
        ]));
        expect(info).toBeNull();
    });

    it('纯叙述回合不会被误判成对白缺失', () => {
        const info = 获取主剧情对白协议缺失信息(response([
            { sender: '旁白', text: '你把灯笼挂在檐下，沿着湿滑的石阶往巷子深处走。' },
            { sender: '旁白', text: '青石板缝里积着雨水，映出一线摇晃的灯火。' },
            { sender: '旁白', text: '院墙上的苔痕被夜风吹得发亮，远处传来更夫收梆子的声响。' },
            { sender: '旁白', text: '你在第三座院门前停下，抬手推了推门环。' }
        ]));
        expect(info).toBeNull();
    });

    it('旁白行太少时不触发，避免短回合误报', () => {
        const info = 获取主剧情对白协议缺失信息(response([
            { sender: '旁白', text: '走不走？' },
            { sender: '旁白', text: '走吧。' }
        ]));
        expect(info).toBeNull();
    });

    it('错误标记可被重试提示识别', () => {
        expect(是否对白协议缺失错误({ reasonType: 'dialogue_protocol_missing' })).toBe(true);
        expect(是否对白协议缺失错误(new Error('x'))).toBe(false);
    });
});
