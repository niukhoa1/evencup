// The send page only exists while a practice season is open, so its tests run on a second server with stand-in addresses.
export const HOST = "http://127.0.0.1:4174", NODE = "http://127.0.0.1:4199", SEAT = "0x00000000000000000000000000000000000000b2";
export const env = { VITE_RPC: NODE, VITE_SEASON: "0x00000000000000000000000000000000000000c3", VITE_SEAT: SEAT };
