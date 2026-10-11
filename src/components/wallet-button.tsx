"use client";

import { useState } from "react";
import { shortAddress } from "@/lib/format";
import { useWallet } from "@/components/wallet";

export function WalletButton() {
  const wallet = useWallet();
  const [open, setOpen] = useState(false);

  if (!wallet.ready) {
    return (
      <button className="btn btn--sm btn--ghost" disabled>
        <span className="spin" />
      </button>
    );
  }

  if (!wallet.address) {
    return (
      <button className="btn btn--sm" onClick={wallet.connect}>
        Connect
      </button>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <button className="btn btn--sm btn--ghost" onClick={() => setOpen((value) => !value)}>
        {shortAddress(wallet.address)}
      </button>
      {open && (
        <div
          className="panel panel--solid"
          style={{ position: "absolute", right: 0, top: "calc(100% + 8px)", width: 240, zIndex: 60, padding: "1rem" }}
        >
          <div className="silk dim" style={{ fontSize: ".8rem" }}>Connected</div>
          <div className="mono" style={{ wordBreak: "break-all", fontSize: ".8rem", margin: ".3rem 0 .8rem" }}>
            {wallet.address}
          </div>
          {wallet.label && <div className="dim" style={{ fontSize: ".8rem", marginBottom: ".8rem" }}>{wallet.label}</div>}
          <div className="stack" style={{ gap: ".5rem" }}>
            <button className="btn btn--sm btn--ghost btn--block" onClick={() => navigator.clipboard.writeText(wallet.address ?? "")}>
              Copy address
            </button>
            <button
              className="btn btn--sm btn--block"
              onClick={async () => {
                setOpen(false);
                await wallet.disconnect();
              }}
            >
              Disconnect
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
