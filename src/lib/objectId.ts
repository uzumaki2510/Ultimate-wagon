/**
 * Generates a MongoDB-compatible ObjectId in the browser, so new records can be
 * linked to each other immediately and keep the same id once saved.
 */
export function newObjectId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  new DataView(bytes.buffer).setUint32(0, Math.floor(Date.now() / 1000));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
