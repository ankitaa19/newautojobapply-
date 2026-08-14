export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

export function toIso(date: Date): string {
  return date.toISOString();
}

export function unixSeconds(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

export function hoursAgo(date: Date, hours: number): Date {
  return new Date(date.getTime() - hours * 60 * 60 * 1000);
}

export function durationMs(start: Date, end: Date): number {
  return end.getTime() - start.getTime();
}
