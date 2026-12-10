import type { CurrentUser, DeviceInput } from "../../api/types.js";
import type { PrivacyService } from "./privacy/privacy-service.js";

export interface AuthPrivacyCoordinatorOptions {
  privacy: PrivacyService;
  saveSession(user: CurrentUser): Promise<void>;
  setCurrentUser(user: CurrentUser | undefined): void;
  startSync(user: CurrentUser, networkEnabled: boolean): Promise<void>;
  stopSync?(): Promise<void>;
  isRestrictedRecovery(user: CurrentUser): Promise<boolean>;
}

export class AuthPrivacyCoordinator {
  readonly #privacy: PrivacyService;
  readonly #saveSession: AuthPrivacyCoordinatorOptions["saveSession"];
  readonly #setCurrentUser: AuthPrivacyCoordinatorOptions["setCurrentUser"];
  readonly #startSync: AuthPrivacyCoordinatorOptions["startSync"];
  readonly #stopSync: AuthPrivacyCoordinatorOptions["stopSync"];
  readonly #isRestrictedRecovery: AuthPrivacyCoordinatorOptions["isRestrictedRecovery"];
  #networkEnabled = false;

  public constructor(options: AuthPrivacyCoordinatorOptions) {
    this.#privacy = options.privacy;
    this.#saveSession = options.saveSession;
    this.#setCurrentUser = options.setCurrentUser;
    this.#startSync = options.startSync;
    this.#stopSync = options.stopSync;
    this.#isRestrictedRecovery = options.isRestrictedRecovery;
  }

  public async activate(user: CurrentUser, networkEnabled: boolean): Promise<void> {
    if (!user.deviceId) throw new Error("当前登录状态缺少设备标识，请重新登录");
    this.#networkEnabled = networkEnabled;
    await this.#stopSync?.();
    await this.#saveSession(user);
    this.#setCurrentUser(user);
    try {
      await this.#prepare(user, user.deviceId, networkEnabled);
    } catch (error: unknown) {
      // A reload must retry startup, not reuse a user whose local store never opened.
      this.#setCurrentUser(undefined);
      throw error;
    }
  }

  async #prepare(user: CurrentUser, deviceId: string, networkEnabled: boolean): Promise<void> {
    if (user.status && user.status !== "active") {
      this.#privacy.setRestrictedRecovery(true);
      return;
    }
    const restricted = await this.#isRestrictedRecovery(user);
    this.#privacy.setRestrictedRecovery(restricted);
    if (restricted) return;
    const allowed = await this.#privacy.prepareForUser(user, deviceId);
    if (allowed && this.#privacy.isServerConsentVerified) {
      await this.#startSync(user, networkEnabled);
    }
  }

  /** Restarts sync after privacy is accepted again, with the network mode this session began with. */
  public resume(user: CurrentUser): Promise<void> {
    return this.#startSync(user, this.#networkEnabled);
  }
}

export function desktopPlatform(): DeviceInput["platform"] {
  if (process.platform === "darwin") return "macos";
  if (process.platform === "win32") return "windows";
  return "linux";
}

export async function withTimeout<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error(message)), milliseconds);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
