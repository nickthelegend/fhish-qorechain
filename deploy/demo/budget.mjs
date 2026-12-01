// MIT · Copyright (c) 2026 Nivesh Gajengi
// All amounts include Diana's six decimal places.
export const firstDay = "2026-12-06", lastDay = "2026-12-15";
export const grantUqor = 375000, settlementUqor = 104545, refillFee = 50000;
export const registrationFee = 100000, fundingFee = 75000;
export const allowance = 6000000 - fundingFee;

export function slotFor(day) {
  if (day < firstDay) return "preview";
  return day <= lastDay ? day : null;
}

// Worst-case reserve after today's account has been prepared.
export function reserveAfter(day) {
  const next = Math.max(Date.parse(firstDay), Date.parse(day) + 86400000);
  const remaining = Math.max(0, 1 + (Date.parse(lastDay) - next) / 86400000);
  return remaining * (grantUqor + settlementUqor + refillFee);
}

const days = (Date.parse(lastDay) - Date.parse(firstDay)) / 86400000 + 1;
if ((days + 1) * (grantUqor + settlementUqor + refillFee) + registrationFee > allowance) {
  throw Error("Scheduled spending exceeds the one-time Diana allowance");
}
