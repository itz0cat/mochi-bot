const { validateBuildLayout } = require('./buildSchema');

/**
 * Strip <think> blocks and markdown fences, then extract the first balanced JSON object.
 */
function extractJsonObject(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  const start = cleaned.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escape) { escape = false; continue; }
    if (ch === '\\' && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const candidate = cleaned.slice(start, i + 1);
        try {
          return JSON.parse(candidate);
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function generateAndValidate({ client, systemPrompt, userPrompt, caps, maxRetries = 2 }) {
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  let lastErrors = [];
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const raw = await client.chat(messages);
    const parsed = extractJsonObject(raw);
    if (!parsed) {
      lastErrors = ['Output was not valid JSON. Return ONLY one valid JSON object.'];
    } else {
      const check = validateBuildLayout(parsed, caps);
      if (check.ok) return { ok: true, layout: parsed, attempts: attempt + 1 };
      lastErrors = check.errors;
    }

    if (attempt < maxRetries) {
      messages.push({ role: 'assistant', content: raw.slice(0, 3500) });
      messages.push({
        role: 'user',
        content: `Your JSON failed validation with these errors:\n- ${lastErrors.slice(0, 12).join('\n- ')}\nFix ALL errors and return ONLY the corrected JSON object.`,
      });
    }
  }

  return { ok: false, errors: lastErrors };
}

module.exports = { extractJsonObject, generateAndValidate };
