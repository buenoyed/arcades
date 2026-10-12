export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startRewardsWorker } = await import("@/lib/rewards");
  startRewardsWorker();
}
