import { createApp, watch } from "vue";

import App from "./App.vue";
import { ignoreHeldEnter } from "./app/held-enter";
import { keepPageFocus } from "./app/page-focus";
import { getBaseDesktopApi } from "./lib/desktop-api";
import {
  appLocale,
  initializeLocale,
  localeCode,
  translate,
  translateFormat,
} from "./i18n/locale";
import "./resume-renderer/style.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/markdown.css";
import "./styles/segment-view.css";
import "./styles/tracker-board.css";
import "./styles/tracker-cards.css";
import "./styles/tracker-forms.css";
import "./styles/tracker-views.css";
import "./styles/tracker-context.css";
import "./styles/tracker-children.css";
import "./styles/tracker-actions.css";
import "./styles/tracker-short.css";
import "./styles/apply-queue.css";
import "./styles/bottom-notices.css";
import "./styles/tracker-insights.css";
import "./styles/sheet-import.css";
import "./styles/job-repository-filter.css";
import "./styles/job-repository-layout.css";
import "./styles/job-repository-list.css";
import "./styles/job-repository-detail.css";
import "./styles/delivery-resume-files.css";
import "./styles/original-file-copy.css";
import "./styles/job-repository-content.css";
import "./styles/job-repository-forms.css";
import "./styles/jd-batch.css";
import "./styles/job-repository-responsive.css";
import "./styles/material-library-layout.css";
import "./styles/material-library-list.css";
import "./styles/material-library-detail.css";
import "./styles/material-library-responsive.css";
import "./styles/experience-library-layout.css";
import "./styles/experience-library-content.css";
import "./styles/experience-library-detail.css";
import "./styles/experience-library-filter.css";
import "./styles/experience-library-editor.css";
import "./styles/experience-library-maintenance.css";
import "./styles/experience-import.css";
import "./styles/experience-history.css";
import "./styles/experience-library-responsive.css";
import "./styles/material-library-layout.css";
import "./styles/material-library-list.css";
import "./styles/material-library-detail.css";
import "./styles/material-library-responsive.css";
import "./styles/page-fields.css";
import "./styles/common-answers.css";
import "./styles/profile-dialog.css";
import "./styles/profile-form.css";
import "./styles/profile-sync-banner.css";

initializeLocale();
// The host draws the tray, the native dialogs and the notifications.
watch(appLocale, (language) => {
  void getBaseDesktopApi().window.setLanguage(language).catch(() => undefined);
}, { immediate: true });
const app = createApp(App);
app.config.globalProperties.$t = translate;
app.config.globalProperties.$locale = localeCode;
app.config.globalProperties.$tf = translateFormat;
app.mount("#app");
keepPageFocus();
ignoreHeldEnter(document);
