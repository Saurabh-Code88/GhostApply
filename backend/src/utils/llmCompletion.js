// Uses request/response fields supported by the installed groq-sdk 0.5.0.
export async function completeWithContent(groq, request, { onRequest = () => {} } = {}) {
  const budget = Math.max(2048, request.max_tokens || 0)
  for (let attempt = 0; attempt < 2; attempt++) {
    onRequest()
    const response = await groq.chat.completions.create({
      ...request,
      max_tokens: budget * (attempt + 1),
    })
    const choice = response.choices?.[0]
    const content = choice?.message?.content
    if (choice?.finish_reason !== 'length' && typeof content === 'string' && content.trim()) {
      return response
    }
    const reason = choice?.finish_reason === 'length' ? 'token limit reached' : 'empty content'
    console.warn(`LLM completion: ${reason}; ${attempt === 0 ? 'retrying once with a larger budget' : 'retry exhausted'}`)
  }
  throw new Error('LLM completion failed: empty or truncated content after retry')
}
