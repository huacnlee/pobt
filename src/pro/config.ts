// Where POBT Pro comes from: the Pro server (the worker of the private repository's `worker/`), which keeps the
// accounts (account.ts), and the Pro package, published beside POBT's own releases.

/** The Pro server. */
export const PRO_SERVER = "https://pobt.madomd.com";

/** The manifest of the Pro package for POBT `version`: a release of POBT's repository of its own (`pro-v<version>`,
 * a prerelease, so POBT's own updates never take it), with its signature and the package beside it. The package's
 * signature, checked against the roots the app trusts, decides what runs; who gets Pro's features is the account's. */
export const proManifestUrl = (version: string) => `https://github.com/huacnlee/pobt/releases/download/pro-v${encodeURIComponent(version)}/latest.json`;
