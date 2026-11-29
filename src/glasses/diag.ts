// Diagnostic lines ([voice], [call], …) that must reach logcat in release test builds too: there,
// console.log at runtime does not show up, console.warn does. In development, plain console.log.
declare const __DEV__: boolean;
export const diag: (...args: unknown[]) => void = typeof __DEV__ !== 'undefined' && __DEV__ ? console.log : console.warn;
