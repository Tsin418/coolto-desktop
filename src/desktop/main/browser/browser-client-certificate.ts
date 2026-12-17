import type { Certificate, Event, WebContents } from "electron";

type SelectClientCertificateListener = (
  event: Event,
  webContents: WebContents,
  url: string,
  certificateList: Certificate[],
  callback: (certificate?: Certificate) => void,
) => void;

export interface ClientCertificateEventSource {
  on(event: "select-client-certificate", listener: SelectClientCertificateListener): unknown;
}

/**
 * 永不向 HTTPS 站点出示系统客户端证书。没有监听器时 Electron 会把证书库
 * （Windows CurrentUser\My / macOS 钥匙串）中的第一张证书静默交给发起 TLS
 * CertificateRequest 的任意站点（页面、iframe 或 fetch）。内置浏览器会打开任意站点，
 * 应用自身窗口只加载本地内容，从不需要客户端证书，因此对所有 webContents 一律不发送。
 */
export function denyClientCertificateSelection(source: ClientCertificateEventSource): void {
  source.on("select-client-certificate", (event, _contents, _url, _list, callback) => {
    event.preventDefault();
    callback();
  });
}
