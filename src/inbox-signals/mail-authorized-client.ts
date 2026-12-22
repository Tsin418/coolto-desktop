import type { MailConnection } from "./inbox-signal-types.js";
import { fetchMailJson, MailHttpError, type MailFetchOptions } from "./mail-http.js";

/**
 * Authorizes each mail API request for one sync run.
 *
 * The token is asked for per request rather than once per run, so a run that
 * outlives the token picks up the provider's own refresh. On a 401 the refused
 * token is reported, the provider is asked once more and the request is retried a
 * single time, but only with a different token. Asking again is what finds out
 * that the user ended the access: the refresh then fails with that reason.
 */
export class MailAuthorizedClient {
  readonly #connection: Pick<MailConnection, "accessToken" | "rejectAccessToken">;
  readonly #options: MailFetchOptions;

  public constructor(connection: Pick<MailConnection, "accessToken" | "rejectAccessToken">, options: MailFetchOptions = {}) {
    this.#connection = connection;
    this.#options = options;
  }

  public async json(url: string, headers: Record<string, string> = {}): Promise<unknown> {
    const token = await this.#connection.accessToken();
    try {
      return await fetchMailJson(url, token, headers, this.#options);
    } catch (error) {
      if (!(error instanceof MailHttpError) || error.status !== 401) throw error;
      this.#connection.rejectAccessToken?.(token);
      const renewed = await this.#connection.accessToken();
      if (renewed === token) throw error;
      return fetchMailJson(url, renewed, headers, this.#options);
    }
  }
}
