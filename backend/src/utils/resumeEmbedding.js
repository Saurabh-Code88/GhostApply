import { classifyEmbeddingError, reportEmbeddingError } from './embeddingErrors.js'

export async function embedSavedResume({ text, clear, generate, save, logger = console }) {
  try {
    // A replaced resume must never retain an embedding of its previous text.
    await clear()
    const embedding = await generate(text)
    await save(embedding)
    logger.log('Resume embedding saved: embeddingReady=true dimensions=384')
    return { embedding, embeddingReady: true }
  } catch (error) {
    const failure = reportEmbeddingError(classifyEmbeddingError(error, 'storage_failed'), line => logger.warn(line))
    return { embedding: null, embeddingReady: false, embeddingError: failure.message, embeddingErrorCategory: failure.category }
  }
}
