import { inr } from "./format";

export function reminderText(name: string, balance: number, shopName: string, upiId: string | null): string {
  return (
    `Namaste ${name} ji,\n${shopName} mein aapka ${inr(balance)} baaki hai.\n` +
    `Kripya jaldi bhugtan karein.` +
    (upiId ? `\nUPI: ${upiId}` : "") +
    `\nDhanyavaad!`
  );
}
