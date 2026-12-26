/** A name without the price a price patch wrote after it into the client's names (`富豪石 ‹0.15E›`). */
export const unpriced = (name) => name.replace(/\s*‹[^›]*›/g, "").trim();
