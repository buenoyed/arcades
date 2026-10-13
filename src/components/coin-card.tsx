import Link from "next/link";
import { coinImage, creatorName, formatPct, formatUsd, timeAgo } from "@/lib/format";
import { providerMeta } from "@/lib/providers";
import type { MarketToken } from "@/lib/markets";
import { ProviderLogo } from "@/components/logo";

export function CoinCard({ token }: { token: MarketToken }) {
  const meta = token.creator ? providerMeta(token.creator.provider) : null;
  return (
    <Link href={`/coin/${token.mint}`} className="coin">
      <div className="coin__top">
        {token.image ? <img className="coin__img" src={coinImage(token.image)!} alt="" loading="lazy" /> : <div className="coin__img" />}
        <div style={{ minWidth: 0 }}>
          <h3 className="coin__name">{token.name}</h3>
          <div className="coin__sym">${token.symbol}</div>
          <div className="dim" style={{ fontSize: ".75rem", marginTop: ".3rem" }}>{timeAgo(token.createdAt)}</div>
        </div>
      </div>
      <div className="coin__for">
        <span className="dim">Fees →</span>
        {token.creator?.avatar && <img src={token.creator.avatar} alt="" />}
        <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {creatorName(token.creator)}
        </span>
        {meta && <span className="tag"><ProviderLogo id={meta.id} size={12} /> {meta.label}</span>}
      </div>
      <div className="coin__stats">
        <span>
          <span className="dim">MC </span>
          {formatUsd(token.marketCapUsd)}
        </span>
        <span className={token.change24h && token.change24h < 0 ? "down" : token.change24h ? "up" : "dim"}>
          {formatPct(token.change24h)}
        </span>
      </div>
      {token.graduated ? (
        <div className="bar" title="Graduated to PumpSwap">
          <span style={{ width: "100%" }} />
        </div>
      ) : token.progress !== null ? (
        <div className="bar" title={`Bonding curve ${(token.progress * 100).toFixed(0)}%`}>
          <span style={{ width: `${Math.max(2, token.progress * 100)}%` }} />
        </div>
      ) : null}
    </Link>
  );
}
