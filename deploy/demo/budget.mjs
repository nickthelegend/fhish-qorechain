// MIT · Copyright (c) 2026 Nivesh Gajengi
// All amounts include Diana's six decimal places.
// December 2 schedule: six accounts on the first day (two issued before the deployer's 12 QOR top-up,
// two for the live signing checks and two left for judging and the film), then two per UTC day through December 15. It is paid only from the
// refill wallet: 5.386192 QOR after the December 1 preview plus the deployer's 12 QOR on December 2.
export const firstDay = "2026-12-02", lastDay = "2026-12-15", firstDayAccounts = 6, dailyAccounts = 2;
export const scheduleBalanceUqor = 5386192 + 12000000;
// A fresh account spends about 0.21 QOR at 112.5 gwei and 0.28 QOR at the 150 gwei cap. Residual gas
// returns to the coprocessor after each payment, so the refill no longer sends a separate settlement grant.
export const grantUqor = 315000, settlementUqor = 0, refillFee = 40000;
export const registrationFee = 100000, fundingFee = 75000;
export const allowance = 6000000 - fundingFee;
const perAccount = grantUqor + settlementUqor + refillFee;

// Each slot is one account. The slot name doubles as its pool day key, so a day can hold several.
export function slotsFor(day) {
  if (day < firstDay || day > lastDay) return [];
  const n = day === firstDay ? firstDayAccounts : dailyAccounts;
  return Array.from({ length: n }, (_, i) => i ? day + "#" + (i + 1) : day);
}
export const slotFor = day => slotsFor(day)[0] ?? null;

function slotsAfter(day) {
  let count = 0;
  for (let t = Math.max(Date.parse(firstDay), Date.parse(day) + 86400000); t <= Date.parse(lastDay); t += 86400000) {
    count += slotsFor(new Date(t).toISOString().slice(0, 10)).length;
  }
  return count;
}
// Worst-case reserve after today's accounts have been prepared.
export function reserveAfter(day) {
  return slotsAfter(day < firstDay ? new Date(Date.parse(firstDay) - 86400000).toISOString().slice(0, 10) : day) * perAccount;
}

export const scheduledSlots = slotsAfter(new Date(Date.parse(firstDay) - 86400000).toISOString().slice(0, 10));
if (scheduledSlots * perAccount > scheduleBalanceUqor) {
  throw Error("Scheduled spending exceeds the refill wallet balance");
}
