/**
 * Feature flags.
 *
 * WALLET_ON: show the wallet, vault, deposit and withdrawal UI.
 * Off for the private, wallet-free build. The wallet code is kept intact
 * (components, /account page, tx dialogs, vault client) — this switch only
 * hides the entry points in the UI. Set to true to bring it all back.
 */
export const WALLET_ON = false;
