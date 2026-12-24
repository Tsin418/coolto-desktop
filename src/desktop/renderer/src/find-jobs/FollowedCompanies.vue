<script setup lang="ts">
import { computed } from "vue";

import type { FoundJobView, JobSearchState } from "@desktop/types";
import FollowedCompany from "./FollowedCompany.vue";
import KnownCompanies from "./KnownCompanies.vue";

const address = defineModel<string>("address", { required: true });
const filter = defineModel<{ keyword: string; city: string }>("filter", { required: true });
const props = defineProps<{
  state: JobSearchState | undefined;
  busy: string;
  error: string | undefined;
  removed: { company: string } | undefined;
  selectedId: string | undefined;
  picked: ReadonlySet<string>;
}>();
const emit = defineEmits<{
  follow: [address: string]; unfollow: [id: string]; restore: []; check: [id?: string]; seen: [id: string]; applyFilter: []; watch: [on: boolean];
  open: [job: FoundJobView]; pick: [id: string, on: boolean]; openPage: [url: string];
}>();

const companies = computed(() => [...props.state?.companies ?? []].sort((left, right) => right.newCount - left.newCount));
/** A page whose jobs cannot be read here can still be read by the user. */
const page = computed(() => /^(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:[/?#]|$)/iu.test(address.value.trim())
  ? address.value.trim().replace(/^(?:https?:\/\/)?/iu, "https://") : "");
const filterChanged = computed(() => filter.value.keyword.trim() !== props.state?.companyFilter.keyword ||
  filter.value.city.trim() !== props.state?.companyFilter.city);
/** The box shows what is stored, so it moves only once that has changed. */
function toggleWatch(event: Event): void {
  const box = event.target as HTMLInputElement;
  const on = box.checked;
  box.checked = Boolean(props.state?.watch);
  emit("watch", on);
}
</script>

<template>
  <div class="followed-companies">
    <form class="followed-add" @submit.prevent="$emit('follow', address)">
      <input v-model="address" maxlength="2000" :placeholder="$t('粘贴公司招聘页的网址')" :aria-label="$t('公司招聘页的网址')" data-testid="follow-address" />
      <button class="primary-button" type="submit" :disabled="Boolean(busy) || !address.trim()" data-testid="follow-submit">
        {{ busy === 'add' ? $t('正在读取…') : $t('关注') }}</button>
    </form>
    <div v-if="error" class="followed-problem" role="alert">
      <p class="form-error">{{ $t(error) }}</p>
      <button v-if="page" class="repository-link-action" type="button" @click="$emit('openPage', page)">{{ $t('在内置浏览器打开') }}</button>
    </div>
    <p v-if="removed" class="followed-removed" role="status">{{ $tf('已取消关注 {company}', { company: $t(removed.company) }) }}
      <button class="repository-link-action" type="button" :disabled="Boolean(busy)" @click="$emit('restore')">{{ $t('重新关注') }}</button></p>

    <template v-if="companies.length">
      <form class="followed-filter" @submit.prevent="$emit('applyFilter')">
        <span>{{ $t('只看') }}</span>
        <input v-model="filter.keyword" maxlength="100" :placeholder="$t('岗位，可留空')" :aria-label="$t('只看的岗位')" />
        <input v-model="filter.city" maxlength="100" :placeholder="$t('城市，可留空')" :aria-label="$t('只看的城市')" />
        <button class="small-secondary-button" type="submit" :disabled="!filterChanged || Boolean(busy)">{{ busy === 'filter' ? $t('正在读取…') : $t('应用') }}</button>
      </form>
      <FollowedCompany v-for="company in companies" :key="company.id" :company="company" :busy="busy === company.id || busy === 'all'" :locked="Boolean(busy)"
        :selected-id="selectedId" :picked="picked" @check="$emit('check', company.id)" @unfollow="$emit('unfollow', company.id)"
        @seen="$emit('seen', company.id)" @open="$emit('open', $event)" @pick="(id, on) => $emit('pick', id, on)" @open-page="$emit('openPage', company.pageUrl)" />
      <div class="followed-watch">
        <label><input type="checkbox" :checked="state?.watch" @change="toggleWatch" />
          {{ $t('打开 Coolto 后每 6 小时看一次有没有新岗位') }}</label>
        <button class="small-secondary-button" type="button" :disabled="Boolean(busy)" @click="$emit('check')">
          {{ busy === 'all' || state?.checking ? $t('正在检查…') : $t('全部检查一次') }}</button>
      </div>
    </template>
    <p v-else class="followed-empty">{{ $t('关注后，新开的岗位会标上「新」。由这台电脑直接读公司的招聘页，不用模型。') }}</p>

    <KnownCompanies v-if="state" :companies="state.knownCompanies" :checked-on="state.knownCompaniesCheckedOn" :busy="Boolean(busy)"
      :open="!companies.length" @follow="$emit('follow', $event)" />
  </div>
</template>
