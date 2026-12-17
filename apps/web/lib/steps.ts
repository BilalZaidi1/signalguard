import { BUILTIN_FIRST_AVAILABLE_OPTION } from "@signalguard/core";

/** How a compiled step's target reads in the UI. */
export function describeSelector(selector: string): string {
  return selector === BUILTIN_FIRST_AVAILABLE_OPTION ? "built-in picker: first in-stock option, checked on every run" : selector;
}
