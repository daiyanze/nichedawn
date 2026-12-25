/** Users from which each step begins: 1, 2, 5, 10, 20, 50 and so on, evenly apart on a scale of tens. Here by itself, as the extension carries it too. */
export const STEPS: number[] = [0, ...Array.from({ length: 8 }, (_, e) => [1, 2, 5].map((m) => m * 10 ** e)).flat()];
export const stepOf = (users: number) => STEPS.filter((s) => s <= users).length - 1;
