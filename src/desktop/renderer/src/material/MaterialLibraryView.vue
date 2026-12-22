<script setup lang="ts">
import { Archive } from "@lucide/vue";
import { computed, onMounted, ref, watch } from "vue";

import type { MaterialApi, MaterialSearchOptions, MaterialView } from "@desktop/types/material";
import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";
import MaterialDetailPanel from "./MaterialDetailPanel.vue";
import MaterialImpactPreview from "./MaterialImpactPreview.vue";
import MaterialLibraryHeader from "./MaterialLibraryHeader.vue";
import MaterialLibraryList from "./MaterialLibraryList.vue";
import { useMaterialActions } from "./use-material-actions";
import { useMaterialExperiences, type ExperienceCatalogApi } from "./use-material-experiences";
import { useMaterialProgress } from "./use-material-progress";

const props = defineProps<{ api?: MaterialApi; experienceApi?: ExperienceCatalogApi }>();
const emit = defineEmits<{ toggleSidebar: []; openChat: [] }>();
const api = computed(() => props.api ?? resolveMaterialApi());
const materials = ref<MaterialView[]>([]);
/** The selected material with its text; the list carries none. */
const detail = ref<MaterialView>();
/** Why the selected material cannot be opened; it can still be deleted. */
const detailError = ref<string>();
const selectedId = ref<string>();
const query = ref("");
const status = ref<MaterialView["status"] | "">("");
const loading = ref(false);
const loadError = ref<string>();
/** Only a list that was read can be empty. */
const loaded = ref(false);
const unavailable = ref(false);
const detailOpen = ref(false);

const selected = computed(() => {
  const listed = materials.value.find((item) => item.materialId === selectedId.value);
  return listed && detail.value?.materialId === listed.materialId ? detail.value : listed;
});
const filterActive = computed(() => Boolean(query.value.trim() || status.value));
const catalogEmpty = computed(() => !loading.value && !materials.value.length && !filterActive.value);
const experiences = useMaterialExperiences(() => props.experienceApi ?? desktopApi.experiences);
const actions = useMaterialActions({
  api: () => api.value,
  selected: () => selected.value,
  reload,
  closed: () => { selectedId.value = undefined; detailOpen.value = false; },
});
const { busy, impact, notice, recognizing } = actions;
const error = computed(() => actions.error.value ?? loadError.value);
useMaterialProgress(() => materials.value, () => recognizing.value, () => load(true));

onMounted(() => { void load(); void experiences.load(); });
watch([query, status], () => { void load(); });
watch(selectedId, () => { detailError.value = undefined; void loadDetail(); });

let loadSequence = 0;

/** `quiet`: a refresh in the background, without the loading state. */
async function load(quiet = false): Promise<void> {
  if (!api.value) { unavailable.value = true; return; }
  const sequence = ++loadSequence;
  const options: MaterialSearchOptions = { limit: 500 };
  const normalizedQuery = query.value.trim();
  if (normalizedQuery) options.query = normalizedQuery;
  if (status.value) options.status = status.value;
  if (!quiet) loading.value = true;
  try {
    const result = await api.value.list(options);
    if (sequence !== loadSequence) return;
    materials.value = result;
    loaded.value = true;
    loadError.value = undefined;
    if (!result.some((item) => item.materialId === selectedId.value)) selectedId.value = result[0]?.materialId;
    if (!result.length) detailOpen.value = false;
    await loadDetail();
  } catch (cause: unknown) {
    if (sequence === loadSequence) loadError.value = ipcErrorText(cause, "材料库加载失败");
  } finally {
    if (sequence === loadSequence) loading.value = false;
  }
}

async function loadDetail(): Promise<void> {
  const materialId = selectedId.value;
  if (!api.value || !materialId) return;
  let failure: string | undefined;
  const view = await api.value.get(materialId).catch((cause: unknown) => { failure = ipcErrorText(cause); return undefined; });
  if (materialId !== selectedId.value) return;
  detail.value = view;
  detailError.value = failure;
}

async function reload(materialId?: string): Promise<void> {
  if (materialId) {
    // A new material must be visible, whatever was being searched for.
    query.value = "";
    status.value = "";
    selectMaterial(materialId);
  }
  await load();
}

function selectMaterial(materialId: string): void {
  selectedId.value = materialId;
  detailOpen.value = true;
}

function clearFilters(): void {
  query.value = "";
  status.value = "";
}

function dismissError(): void {
  actions.error.value = undefined;
  loadError.value = undefined;
}

function linked(): void {
  void load();
  void experiences.load();
}

function resolveMaterialApi(): MaterialApi | undefined {
  const root = window as unknown as { coolto?: { material?: MaterialApi } };
  return root.coolto?.material;
}
</script>

<template>
  <div
    class="material-library-view tracker-view"
    :class="{ 'detail-open': detailOpen }"
    @dragover.prevent
    @drop.prevent="actions.dropFiles([...$event.dataTransfer?.files ?? []])"
  >
    <MaterialLibraryHeader
      :query="query"
      :status="status"
      :loading="loading"
      :busy="busy"
      :api-ready="Boolean(api)"
      @update:query="query = $event"
      @update:status="status = $event"
      @toggle-sidebar="emit('toggleSidebar')"
      @import-files="actions.chooseFiles"
      @export-package="actions.exportPackage"
      @restore-package="actions.restorePackage"
      @refresh="load()"
      @clear-filters="clearFilters"
    />
    <div v-if="error" class="tracker-error-banner material-error-banner" role="alert">
      <span>{{ error }}</span>
      <button type="button" @click="dismissError">{{ $t('关闭') }}</button>
    </div>
    <p v-if="notice" class="material-notice" role="status">{{ notice }}</p>
    <div v-if="unavailable" class="material-page-state">
      <strong>{{ $t('材料库暂时无法打开') }}</strong>
      <p>{{ $t('请重新启动应用后再试。') }}</p>
    </div>
    <div v-else-if="loading && !materials.length" class="material-page-state">{{ $t('正在加载…') }}</div>
    <div v-else-if="!loaded" class="material-page-state">
      <strong>{{ $t('材料库加载失败') }}</strong>
      <button class="secondary-button" type="button" @click="load()">{{ $t('重试') }}</button>
    </div>
    <div v-else-if="catalogEmpty" class="material-page-state">
      <Archive :size="23" aria-hidden="true" />
      <strong>{{ $t('还没有材料') }}</strong>
      <p>{{ $t('选择 PDF、DOCX、TXT、MD、PNG 或 JPG，材料只保存在本机。') }}</p>
      <button class="primary-button" type="button" :disabled="busy || !api" @click="actions.chooseFiles">
        {{ $t('导入材料') }}
      </button>
    </div>
    <div v-else-if="!materials.length" class="material-page-state">
      <strong>{{ $t('没有符合当前搜索或筛选条件的材料') }}</strong>
      <button class="secondary-button" type="button" @click="clearFilters">{{ $t('清除筛选') }}</button>
    </div>
    <div v-else class="material-library-body">
      <MaterialLibraryList :materials="materials" :selected-id="selectedId" @select="selectMaterial" />
      <div class="material-detail-pane">
        <MaterialDetailPanel
          v-if="selected && api"
          :api="api"
          :material="selected"
          :experiences="experiences"
          :busy="busy"
          :unreadable="detailError"
          :recognizing="recognizing.includes(selected.materialId)"
          @back="detailOpen = false"
          @ocr="actions.recognize"
          @confirm-ocr="actions.confirmText"
          @delete="actions.askDelete"
          @changed="linked"
          @error="actions.error.value = $event"
        />
      </div>
    </div>
    <div v-if="impact" class="material-overlay">
      <MaterialImpactPreview
        :impact="impact"
        :experiences="experiences"
        :title="selected?.title ?? ''"
        :busy="busy"
        @cancel="actions.cancelDelete"
        @confirm="actions.confirmDelete"
      />
    </div>
  </div>
</template>
