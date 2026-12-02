// POBT Pro's parts, registered as the app starts (src/pro/registry.ts). This is the free app's: it has none. POBT Pro
// is built from a private repository that puts its own file here, which registers its pages, tools and service
// modules; it then runs as a signed package of the app's code (src/pro/Pro.tsx installs it).

/** Whether this is POBT Pro's code. */
export const IS_PRO = false;

/** Registers Pro's parts: nothing in the free app. */
export function registerPro(): void {}
