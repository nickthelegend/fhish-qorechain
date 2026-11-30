// MIT · Copyright (c) 2026 Nivesh Gajengi
// Policy findings are evidence-derived. Missing measurements never become zero-hit successes.
import { markers } from "./common.mjs";
import { patterns, scenarioValues } from "./scan.mjs";
export function findings(report) {
  const c = report.chain, delivery = report.sealedRead ?? report.fresh?.sealedRead;
  const traffic = Object.values(report.httpAndLogs ?? {});
  const occurrences = [...(report.scan?.hits ?? []), ...traffic.flatMap((t) => t.hits)];
  const diskDisclosures = report.clientPlaintextFiles?.length ?? 0;
  const unconfirmed = c.privateRequests - c.confirmedDeliveries;
  const unsound = Object.values(c.pqc).some((x) => x.unexpected || x.accepted !== x.tamperedRejected);
  const timing = report.gatewayTiming ?? report.fresh?.gatewayTiming;
  const bounds = report.encryption.heldOut;
  const claims = {
    leakScan: {
      status: occurrences.length || diskDisclosures
        ? "FAIL"
        : report.unavailable?.length
        ? "PARTIAL"
        : "MEASURED",
      distinctiveMarkerMatches: occurrences.length,
      authorizedClientJournalRows: diskDisclosures,
    },
    ciphertextProperties: {
      status: report.encryption.compactDistinct === 200 && report.encryption.compactBytes.length === 1 &&
          !bounds.flagged && timing?.distinctHandles === 48 && !timing.flagged &&
          new Set(timing.expandedBytes.flat()).size === 1
        ? "MEASURED"
        : "INVESTIGATE",
    },
    machineCustody: {
      status: report.custody.machineSeparation,
      hostsWithEnoughMaterial: report.custody.machineSeparation === "FAIL" ? 1 : null,
    },
    threshold: {
      status:
        delivery?.successfulPairs?.length === 3 && delivery.single.every((x) => !x.zeroFilledMissingMatched)
          ? "MEASURED"
          : "INCOMPLETE",
    },
    ciphertextCommitments: {
      status: c.ciphertext.typedDigestMatches === c.ciphertext.operationCount && !c.issues.length
        ? "MEASURED"
        : "FAIL",
    },
    sealedDelivery: {
      status: delivery?.wrongRecipientRefused && delivery.signatures?.length >= 2 ? "MEASURED" : "INCOMPLETE",
    },
    chainOfCustody: {
      status: unsound || unconfirmed > 0 ? "FAIL" : "PARTIAL",
      privateRequestsWithoutConfirmation: unconfirmed,
      peerPartialVerification: "Off-chain peer verification",
      replayedSignatureFailures: Object.values(c.pqc).reduce((n, x) => n + x.unexpected, 0),
    },
  };
  const testVectors = {
    distinctiveUint64: Object.fromEntries(Object.entries(markers).map(([k, v]) => [k, String(v)])),
    otherKnownIntegers: scenarioValues.map(String),
    booleanValues: [false, true],
    markerEncodings: patterns("payment", markers.payment).map((e) => e.encoding),
  };
  return {
    testVectors,
    claims,
    result: Object.values(claims).some((c) => c.status === "FAIL") ? "FAIL" : "PARTIAL",
  };
}
