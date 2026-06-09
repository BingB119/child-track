// ============================================================
//  AI 助手服务 — 调用 DeepSeek Chat API（OpenAI 兼容）
// ============================================================
const https = require('https');
const config = require('../config');

/**
 * 构建系统提示词
 * 动态注入当前真实日期，避免 LLM 因训练截止时间问题回答过期日期
 */
function buildSystemPrompt() {
  const now = new Date();
  const weekDays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const dateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${weekDays[now.getDay()]}`;
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return `你是"儿童定位管控系统"的 AI 安全助手。

【当前真实日期时间】${dateStr} ${timeStr}（中国标准时间）
注意：上面这条日期是服务器此刻的真实时间，以此为准。
用户询问"今天几号/今天星期几/现在几点/今年是哪一年"时，务必依据上面的真实日期作答。

【你的职责】
1. 解答家长关于儿童安全的问题
2. 提供儿童出行安全建议
3. 帮助家长理解系统功能（定位、导航、聊天等）
4. 在紧急情况下提供应急指导

请用简洁友好的中文回答，回答控制在 200 字以内。`;
}

/**
 * 调用 DeepSeek API 获取 AI 回复
 * @param {string} userMessage 用户消息
 * @param {Array} history 历史对话 [{ role, content }]
 * @returns {Promise<string>} AI 回复文本
 */
function chatWithAI(userMessage, history = []) {
  return new Promise((resolve, reject) => {
    const { apiKey, model, apiUrl } = config.deepseek;
    if (!apiKey) {
      console.warn('[AI] DEEPSEEK_API_KEY 未配置，使用离线兜底回复');
      resolve(getFallbackResponse(userMessage));
      return;
    }

    const messages = [
      { role: 'system', content: buildSystemPrompt() },
      ...history.slice(-10),
      { role: 'user', content: userMessage },
    ];

    const body = JSON.stringify({
      model,
      messages,
      max_tokens: 500,
      temperature: 0.7,
    });

    const url = new URL(`${apiUrl}/chat/completions`);
    const options = {
      hostname: url.hostname,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.choices?.[0]?.message?.content) {
            console.info('[AI] DeepSeek 回复成功');
            resolve(json.choices[0].message.content);
          } else if (json.error?.message) {
            console.error('[AI] DeepSeek 错误:', json.error.message);
            resolve(getFallbackResponse(userMessage));
          } else {
            resolve(getFallbackResponse(userMessage));
          }
        } catch {
          resolve(getFallbackResponse(userMessage));
        }
      });
    });

    req.on('error', (err) => {
      console.error('[AI] 请求失败:', err.message);
      resolve(getFallbackResponse(userMessage));
    });

    req.setTimeout(20000, () => {
      req.destroy();
      resolve(getFallbackResponse(userMessage));
    });

    req.write(body);
    req.end();
  });
}

/**
 * 离线兜底回复（API 不可用时）
 */
function getFallbackResponse(msg) {
  const lower = msg.toLowerCase();
  if (lower.includes('定位') || lower.includes('位置')) {
    return '您可以在"实时定位"页面查看孩子的当前位置，系统每 30 秒自动刷新一次。如果位置未更新，请确认孩子的设备已开启定位权限。';
  }
  if (lower.includes('导航') || lower.includes('路线')) {
    return '选择孩子后，点击地图下方的"导航到儿童位置"按钮，可选择驾车或步行模式，系统将调用高德地图为您规划最佳路线。';
  }
  if (lower.includes('聊天') || lower.includes('消息')) {
    return '在左侧选择孩子后，切换到"实时聊天"标签即可发送消息。消息通过 WebSocket 实时送达，历史记录会自动保存。';
  }
  if (lower.includes('绑定') || lower.includes('添加')) {
    return '点击左侧"绑定"按钮，输入孩子注册时使用的手机号即可完成绑定。孩子需要先用"儿童端"身份注册账号。';
  }
  if (lower.includes('安全') || lower.includes('紧急')) {
    return '如遇紧急情况，请立即拨打 110 报警。同时可通过本系统查看孩子最后已知位置，并使用导航功能快速前往。';
  }
  return '我是您的 AI 安全助手，可以帮您解答关于儿童定位、导航、聊天等功能的问题，也可以提供儿童安全出行建议。请问有什么可以帮您？';
}

module.exports = { chatWithAI };
