import { describeBuiltinSelector } from "@signalguard/core";

/** How a compiled step's target reads in the UI: built-in steps in words, anything else as its CSS selector. */
export function describeSelector(selector: string): string {
  return describeBuiltinSelector(selector) ?? selector;
}
