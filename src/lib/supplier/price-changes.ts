export type PricePoint = {
  productId: string
  source: "Catalogue" | "Request reply"
  price: string
  at: Date
}

/** Old → new pairs per item and source, newest first. First-time prices are not changes. */
export function priceChanges<T extends PricePoint>(points: T[]) {
  const last = new Map<string, string>()
  return [...points]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .flatMap((point) => {
      const key = `${point.source}:${point.productId}`
      const oldPrice = last.get(key)
      last.set(key, point.price)
      return oldPrice === undefined || oldPrice === point.price ? [] : [{ ...point, oldPrice }]
    })
    .reverse()
}
