import { createHash, createHmac, randomBytes, scrypt as scryptCallback, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Redis } from "ioredis";

const scrypt = promisify(scryptCallback);
const SESSION_TTL_SECONDS = 60 * 60 * 12;
const LOGIN_WINDOW_SECONDS = 60 * 15;
const LOGIN_MAX_ATTEMPTS = 8;

export interface SessionIdentity {
  username: string;
  csrfToken: string;
  sessionToken?: string;
}

export function createPasswordHash(password: string, salt = randomBytes(16).toString("hex")): string {
  const hash = scryptSync(password, salt, 64);
  return `scrypt:${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const [algorithm, salt, expectedHex] = encodedHash.split(":");
  if (algorithm !== "scrypt" || !salt || !expectedHex || !/^[a-f\d]{128}$/i.test(expectedHex)) return false;
  const derived = await scrypt(password, salt, 64) as Buffer;
  const expected = Buffer.from(expectedHex, "hex");
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

export class SessionAuth {
  private readonly redis: Redis;

  constructor(
    redisUrl: string,
    private readonly username: string,
    private readonly passwordHash: string,
    private readonly sessionSecret: string,
  ) {
    this.redis = new Redis(redisUrl, { connectTimeout: 5000, maxRetriesPerRequest: 2, enableReadyCheck: true });
  }

  async login(username: string, password: string, remoteAddress: string): Promise<SessionIdentity> {
    const rateKey = `dev-team:login:${createHash("sha256").update(`${remoteAddress}:${username.toLowerCase()}`).digest("hex")}`;
    const attempts = Number(await this.redis.get(rateKey) ?? 0);
    if (attempts >= LOGIN_MAX_ATTEMPTS) throw new Error("Too many login attempts. Try again in 15 minutes.");
    const usernameMatches = timingSafeEqual(
      createHash("sha256").update(username).digest(),
      createHash("sha256").update(this.username).digest(),
    );
    const passwordMatches = await verifyPassword(password, this.passwordHash);
    if (!usernameMatches || !passwordMatches) {
      await this.redis.multi().incr(rateKey).expire(rateKey, LOGIN_WINDOW_SECONDS).exec();
      throw new Error("Invalid username or password.");
    }
    await this.redis.del(rateKey);
    const id = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(32).toString("base64url");
    await this.redis.set(this.sessionKey(id), JSON.stringify({ username: this.username, csrfToken }), "EX", SESSION_TTL_SECONDS);
    return { username: this.username, csrfToken, sessionToken: this.sign(id) };
  }

  async readSession(cookieValue: string | undefined): Promise<SessionIdentity | undefined> {
    const id = this.verify(cookieValue);
    if (!id) return undefined;
    const stored = await this.redis.get(this.sessionKey(id));
    if (!stored) return undefined;
    try {
      const value = JSON.parse(stored) as SessionIdentity;
      return { username: value.username, csrfToken: value.csrfToken };
    } catch {
      return undefined;
    }
  }

  async logout(cookieValue: string | undefined): Promise<void> {
    const id = this.verify(cookieValue);
    if (id) await this.redis.del(this.sessionKey(id));
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }

  private sign(id: string): string {
    const signature = createHmac("sha256", this.sessionSecret).update(id).digest("base64url");
    return `${id}.${signature}`;
  }

  private verify(value: string | undefined): string | undefined {
    if (!value) return undefined;
    const separator = value.lastIndexOf(".");
    if (separator < 1) return undefined;
    const id = value.slice(0, separator);
    const supplied = Buffer.from(value.slice(separator + 1));
    const expected = Buffer.from(createHmac("sha256", this.sessionSecret).update(id).digest("base64url"));
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return undefined;
    return id;
  }

  private sessionKey(id: string): string {
    return `dev-team:session:${createHash("sha256").update(id).digest("hex")}`;
  }
}
