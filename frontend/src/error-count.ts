type CountHandler = (count: number) => void
type InvalidateHandler = () => void

const countHandlers = new Set<CountHandler>()
const invalidateHandlers = new Set<InvalidateHandler>()

/** Publishes a freshly fetched error count to the navigation shell. */
export function publishErrorCount(count: number): void {
  for (const handler of [...countHandlers]) handler(count)
}

/** Asks the navigation shell to re-fetch the error count after an in-place change. */
export function invalidateErrorCount(): void {
  for (const handler of [...invalidateHandlers]) handler()
}

export function subscribeErrorCount(handlers: {
  onCount: CountHandler
  onInvalidate: InvalidateHandler
}): () => void {
  countHandlers.add(handlers.onCount)
  invalidateHandlers.add(handlers.onInvalidate)
  return () => {
    countHandlers.delete(handlers.onCount)
    invalidateHandlers.delete(handlers.onInvalidate)
  }
}
