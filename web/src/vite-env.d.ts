/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Set for a rehearsal against a local copy of the chain. */
  readonly VITE_RPC?: string;
  readonly VITE_SEASON?: string;
  readonly VITE_SEAT?: string;
}
