import { verifyLaunched } from "@/lib/launch";
import { addToken, listPending, takePending } from "@/lib/store";

let lastSweep = 0;

/** Picks up launches whose tab closed before /confirm ran. */
export async function sweepPending() {
  if (Date.now() - lastSweep < 15_000) return;
  lastSweep = Date.now();
  const pending = listPending().slice(0, 10);
  await Promise.all(
    pending.map(async (item) => {
      const live = await verifyLaunched(item.mint, item.creatorWallet).catch(() => false);
      if (!live) return;
      takePending(item.mint);
      const { expiresAt: _expires, ...rest } = item;
      addToken({ ...rest, signature: "", createdAt: new Date().toISOString() });
    }),
  );
}
