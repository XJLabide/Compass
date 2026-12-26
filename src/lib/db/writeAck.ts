const WRITE_ACK_GUARD_MS = 1200;

/**
 * Wait briefly for the server to confirm a write. Offline, Firestore keeps the
 * write on the device and its promise stays open, so after the wait the change
 * counts as "pending". A rejected write still rejects here if it fails in time;
 * attach a `catch` to the original promise to hear about later failures.
 */
export function waitForWriteAcknowledgement(
  write: Promise<unknown>,
): Promise<"saved" | "pending"> {
  let timeoutId: number | undefined;
  return Promise.race([
    write.then(() => "saved" as const),
    new Promise<"pending">((resolve) => {
      timeoutId = window.setTimeout(() => resolve("pending"), WRITE_ACK_GUARD_MS);
    }),
  ]).finally(() => {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  });
}
