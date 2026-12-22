import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import type {
  DesktopApi, MailConnectionProvider, MailConnectionView, MailProviderView,
} from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";

export type MailNotice =
  { kind: "connected"; accountEmail: string } | { kind: "disconnected"; accessRevoked: boolean };

/** The direct Gmail and Outlook connections of Settings: one sign-in or change at a time. */
export function useMailConnections(api: DesktopApi) {
  const providers = ref<MailProviderView[]>([]);
  const connections = ref<MailConnectionView[]>([]);
  const busy = ref<{ provider: MailConnectionProvider; action: "connect" | "disconnect" }>();
  const errors = ref<Partial<Record<MailConnectionProvider | "list", string>>>({});
  const notices = ref<Partial<Record<MailConnectionProvider, MailNotice>>>({});
  let canceled = false;

  onMounted(load);
  // Nobody can answer a sign-in whose Settings page is gone.
  onBeforeUnmount(() => { if (busy.value?.action === "connect") void api.mailConnections.cancelConnect(); });

  async function load(): Promise<void> {
    // Apart from each other: an unreadable connection file must not take the buttons away.
    const [available, saved] = await Promise.allSettled([
      api.mailConnections.providers(), api.mailConnections.list(),
    ]);
    if (available.status === "fulfilled") providers.value = available.value;
    if (saved.status === "fulfilled") connections.value = saved.value;
    const failed = [available, saved].find((item) => item.status === "rejected");
    errors.value = failed?.status === "rejected" ? { list: ipcErrorText(failed.reason) } : {};
  }

  async function run(
    provider: MailConnectionProvider, action: "connect" | "disconnect", work: () => Promise<MailNotice>,
  ): Promise<void> {
    busy.value = { provider, action };
    errors.value = {};
    notices.value = {};
    canceled = false;
    let failure: string | undefined;
    try {
      notices.value = { [provider]: await work() };
    } catch (cause) {
      failure = canceled ? undefined : ipcErrorText(cause);
    }
    await load();
    if (failure) errors.value = { ...errors.value, [provider]: failure };
    busy.value = undefined;
  }

  return {
    providers, connections, busy, errors, notices, load,
    usable: computed(() => connections.value.filter((item) => !item.needsReconnect)),
    connect: (provider: MailConnectionProvider) => run(provider, "connect", async () => ({
      kind: "connected", accountEmail: (await api.mailConnections.connect(provider)).accountEmail,
    })),
    disconnect: (connection: MailConnectionView) => run(connection.provider, "disconnect", async () => ({
      kind: "disconnected",
      accessRevoked: (await api.mailConnections.disconnect(connection.id)).accessRevoked,
    })),
    cancelConnect: async (): Promise<void> => {
      canceled = true;
      await api.mailConnections.cancelConnect();
    },
  };
}
