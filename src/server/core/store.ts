// Subconjunto de Redis que usa el juego. El cliente real de Devvit lo cumple tal cual,
// y los tests usan una versión en memoria (memoryStore.ts).

export type ZEntry = { member: string; score: number };

export type Store = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<unknown>;
  del(...keys: string[]): Promise<void>;
  incrBy(key: string, value: number): Promise<number>;

  hGet(key: string, field: string): Promise<string | undefined>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  /** Devuelve 1 si escribió el campo y 0 si ya existía. Es la base de las reservas atómicas. */
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hDel(key: string, fields: string[]): Promise<number>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;

  zIncrBy(key: string, member: string, value: number): Promise<number>;
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: { reverse?: boolean; by: 'score' | 'lex' | 'rank' }
  ): Promise<ZEntry[]>;
};
