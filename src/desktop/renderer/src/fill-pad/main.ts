import { createApp, watchEffect } from "vue";

import type { FillPadWindowApi } from "../../../shared/types/fill-pad";
import { ignoreHeldEnter } from "../app/held-enter";
import { appLocale, initializeLocale, localeCode, translate, translateFormat } from "../i18n/locale";
import "../styles/tokens.css";
import "../styles/base-foundations.css";
import "../styles/app-scrollbar.css";
import "../styles/base-form-controls.css";
import "../styles/accessibility.css";
import FillPadApp from "./FillPadApp.vue";
import "./pad.css";
import "./pad-items.css";

// The theme and the language are those of the main window, also when they change there.
const applyTheme = (): void => {
  document.documentElement.classList.toggle("dark", localStorage.getItem("coolto-theme") === "dark");
};
applyTheme();
initializeLocale();
window.addEventListener("storage", applyTheme);
watchEffect(() => {
  document.documentElement.lang = appLocale.value;
  document.title = translate("填表小窗");
});

const api = (window as unknown as { cooltoPad: FillPadWindowApi }).cooltoPad;
const app = createApp(FillPadApp, { api });
app.config.globalProperties.$t = translate;
app.config.globalProperties.$locale = localeCode;
app.config.globalProperties.$tf = translateFormat;
app.mount("#app");
ignoreHeldEnter(document);
