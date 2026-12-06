export interface RedisConnectionOptions {
  tls?: { servername: string };
}

export function redisConnectionOptions(redisUrl: string): RedisConnectionOptions {
  const parsed = new URL(redisUrl);
  return parsed.protocol === "rediss:"
    ? { tls: { servername: parsed.hostname } }
    : {};
}
