const number = new Intl.NumberFormat("en-US");
export const figure = (n: number) => number.format(n);
/** The start and the end of a long value. The full value belongs in a title or a details view. */
export const short = (value: string, head = 6, tail = 4) => `${value.slice(0, head)}…${tail ? value.slice(-tail) : ""}`;
