import { useEffect, useState } from "react";
import { QoreChainProvider, useConnect, useAccount } from "@qorechain/react";
import { discoverQorexEip1193 } from "@qorechain/qorex-types";
import { createWalletClient, custom } from "viem";
import { chain, NETWORK, short } from "./fhish.js";

const config = { network: "testnet" };

function Button({ selected, onSelect }) {
  const { connect, disconnect, isConnecting } = useConnect();
  const { addresses } = useAccount();
  const [provider, setProvider] = useState(null);
  const [error, setError] = useState("");
  const active = selected && provider && addresses.evm;

  useEffect(() => {
    if (!active) return;
    const reset = () => {
      disconnect();
      setProvider(null);
      onSelect(null);
      setError("The wallet connection changed. Reconnect QoreX to continue.");
    };
    const events = ["accountsChanged", "chainChanged", "disconnect"];
    for (const event of events) provider.on?.(event, reset);
    return () => {
      for (const event of events) provider.removeListener?.(event, reset);
    };
  }, [active, provider, disconnect, onSelect]);

  async function choose() {
    setError("");
    if (active) {
      disconnect();
      setProvider(null);
      onSelect(null);
      return;
    }
    try {
      const qorex = window.qorex?.evm ?? (await discoverQorexEip1193());
      if (!qorex) throw new Error("Install the QoreX extension or open this page in the QoreX app.");
      if (Number(await qorex.request({ method: "eth_chainId" })) !== chain.id)
        throw new Error("Switch to the Diana testnet in QoreX, then reconnect.");
      await connect({ kind: "evm", provider: qorex });
      const [address] = await qorex.request({ method: "eth_accounts" });
      if (!address) throw new Error("QoreX returned no connected account.");
      const wallet = createWalletClient({ key: "qorex", chain, account: address, transport: custom(qorex) });
      setProvider(qorex);
      onSelect(wallet);
    } catch (cause) {
      disconnect();
      setError(cause.shortMessage ?? cause.message);
    }
  }
  return (
    <>
      <button className="btn ghost" disabled={isConnecting} onClick={choose}>
        {active
          ? `Disconnect QoreX · ${short(addresses.evm)}`
          : isConnecting
            ? "Connecting QoreX…"
            : "Connect QoreX"}
      </button>
      {error && (
        <p className="setup" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export default function QorexConnect(props) {
  if (NETWORK === "local")
    return (
      <a
        className="btn ghost"
        href="?network=diana#/pay"
        title="Use your QoreX wallet on Diana"
      >
        Connect QoreX
      </a>
    );
  return (
    <QoreChainProvider config={config}>
      <Button {...props} />
    </QoreChainProvider>
  );
}
