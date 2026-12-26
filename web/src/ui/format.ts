const number = new Intl.NumberFormat("en-US");
export const figure = (n: number) => number.format(n);
/** 2026-12-26 as "26 December 2026", the same in every time zone. */
export const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));
/** The start and the end of a long value. The full value belongs in a title or a details view. */
export const short = (value: string, head = 6, tail = 4) => `${value.slice(0, head)}…${tail ? value.slice(-tail) : ""}`;
