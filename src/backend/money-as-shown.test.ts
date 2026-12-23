import { readMoneyAsShown } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";

describe("money as the page showed it", () => {
  it("keeps a rupee price exactly as printed", () => {
    const reading = readMoneyAsShown("₹1,29,900");
    expect(reading).toEqual({ text: "₹1,29,900", amount: "1,29,900", currency: "INR", symbol: "₹" });
    expect(reading?.text).toBe("₹1,29,900");
  });

  it("keeps a dollar price exactly as printed and does not call it a currency it cannot prove", () => {
    const reading = readMoneyAsShown("$1,299.00");
    expect(reading).toEqual({ text: "$1,299.00", amount: "1,299.00", currency: null, symbol: "$" });
    expect(reading?.text).toBe("$1,299.00");
  });

  it("takes the code when the page prints one", () => {
    expect(readMoneyAsShown("1 299,00 PLN")).toMatchObject({ currency: "PLN", amount: "1 299,00" });
    expect(readMoneyAsShown("USD 1,299")).toMatchObject({ currency: "USD", amount: "1,299" });
  });

  it("refuses to invent a currency for a bare number", () => {
    expect(readMoneyAsShown("1,299")).toEqual({ text: "1,299", amount: "1,299", currency: null, symbol: "" });
  });

  it("reads nothing from text with no number in it", () => {
    expect(readMoneyAsShown("Price unavailable")).toBeNull();
  });
});
