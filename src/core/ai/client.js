const { sleep } = require('../util');

function createClient(overrides = {}) {
  const baseUrl = (overrides.baseUrl || process.env.AI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
  const apiKey = overrides.apiKey || process.env.AI_API_KEY || '';
  const model = overrides.model || process.env.AI_MODEL || 'qwen/qwen3.8-27b';
  const fallbackModel = overrides.fallbackModel || process.env.AI_FALLBACK_MODEL || 'llama-3.3-70b-versatile';
  const timeoutMs = overrides.timeoutMs || 60_000;
  const fetchImpl = overrides.fetchImpl || fetch;

  async function requestOnce(messages, targetModel, useJsonFormat) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const body = {
        model: targetModel,
        messages,
        temperature: 0.4,
        max_tokens: 4096,
      };
      if (useJsonFormat) body.response_format = { type: 'json_object' };

      const res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });

      const text = await res.text();
      if (!res.ok) {
        const err = new Error(`AI HTTP ${res.status}: ${text.slice(0, 300)}`);
        err.status = res.status;
        throw err;
      }
      const json = JSON.parse(text);
      const content = json?.choices?.[0]?.message?.content;
      if (!content) throw new Error('Empty response from AI provider');
      return content;
    } finally {
      clearTimeout(timer);
    }
  }

  async function chat(messages) {
    if (!apiKey) throw new Error('AI_API_KEY is not configured.');

    const models = [model, fallbackModel].filter(Boolean);
    let lastErr = null;
    let tryJson = true;

    for (const m of models) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return await requestOnce(messages, m, tryJson);
        } catch (err) {
          lastErr = err;
          if (err.status === 400 && tryJson) {
            tryJson = false;
            continue;
          }
          if (err.status === 429 || (err.status >= 500 && err.status < 600) || err.name === 'AbortError') {
            await sleep(1000 * (attempt + 1));
            continue;
          }
          break;
        }
      }
    }
    throw lastErr || new Error('AI request failed');
  }

  return { chat };
}

module.exports = { createClient };
