/** The text a winner signs to view their prizes. Shared by the browser and the server check. */
export function rewardsMessage(address: string, issuedAt: string) {
  return `ARCADES rewards\nShow the prizes won by this wallet.\nWallet: ${address}\nIssued: ${issuedAt}`;
}
