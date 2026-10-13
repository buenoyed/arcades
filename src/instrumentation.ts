export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startRewardsWorker } = await import("@/lib/rewards");
    startRewardsWorker();
  }
}
