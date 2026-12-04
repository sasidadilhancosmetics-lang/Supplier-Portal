export function hasQuantity(value: string) {
  return value.trim() !== "" && !/^0+(?:\.0+)?$/.test(value.trim());
}

/** Request items where no row (incl. split-date rows) got a qty. */
export function skippedRequestItemIds(formData: FormData) {
  const keys = formData.getAll("allocationRowKey").map(String);
  const itemIds = formData.getAll("requestItemId").map(String);
  const ordered = new Set<string>();
  const all = new Set<string>();
  keys.forEach((key, index) => {
    const itemId = itemIds[index];
    if (!itemId) return;
    all.add(itemId);
    if (hasQuantity(String(formData.get("quantity:" + key) ?? ""))) ordered.add(itemId);
  });
  return [...all].filter((id) => !ordered.has(id));
}
