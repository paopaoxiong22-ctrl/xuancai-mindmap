// 单独安装的版本怎么问 Claude：用使用者自己的密钥，经官方 SDK 发出去。桌面版在主进程里跑，安卓版在页面里跑。
import Anthropic from '@anthropic-ai/sdk'
export const MODEL = 'claude-opus-5-6'
export const code = e => e instanceof Anthropic.APIUserAbortError ? 'cancelled'
  : e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError ? 'bad_key'
  : e instanceof Anthropic.APIError && (e.type === 'billing_error' || e.status === 402) ? 'no_money'
  : e instanceof Anthropic.RateLimitError ? 'rate_limited'
  : e instanceof Anthropic.ContentTooLargeError ? 'prompt_too_large'
  : e?.code || 'network'
const fail = c => Object.assign(new Error(c), { code: c })

export const client = (apiKey, more) => new Anthropic({ apiKey, ...more })
// 查一下密钥能不能用：只读模型信息，不花钱
export async function check(c) { try { await c.models.retrieve(MODEL) } catch (e) { throw fail(code(e)) } }

// onText 每次给到目前为止的全文，和页面里 sample 的用法一样
export async function ask(c, prompt, { signal, onText } = {}) {
  let all = ''
  try {
    const s = c.beta.messages.stream({
      model: MODEL, max_tokens: 32000, output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      messages: [{ role: 'user', content: prompt }]
    }, { signal })
    s.on('text', t => { all += t; onText?.({ text: all }) })
    const m = await s.finalMessage()
    if (m.stop_reason === 'refusal') throw fail('refused')
    const text = m.content.filter(b => b.type === 'text').map(b => b.text).join('')
    if (!text.trim()) throw fail('empty_completion')
    return { text, truncated: m.stop_reason === 'max_tokens' }
  } catch (e) { throw fail(code(e)) }
}
// 从回答里取出那个 JSON 对象
export function pickJson(text) {
  try { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) } catch { throw fail('invalid_json') }
}
