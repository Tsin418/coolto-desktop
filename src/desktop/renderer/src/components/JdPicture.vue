<script setup lang="ts">
/** A screenshot of a job, from a chat group or an app: its text is read into the description box. */
import { ImagePlus } from "@lucide/vue";
import { computed, onBeforeUnmount, ref } from "vue";

import { desktopApi } from "../lib/desktop-api";
import NoticePicture from "../mail/NoticePicture.vue";
import { useNoticePicture } from "../mail/use-notice-picture";

const text = defineModel<string>({ required: true });
const pictures = useNoticePicture(desktopApi, computed({ get: () => text.value, set: (next) => { text.value = next; } }), true);
const { picture, reading, error, read, clear, recognize } = pictures;
const chooser = ref<HTMLInputElement>();

function choose(event: Event): void {
  const input = event.target as HTMLInputElement;
  pictures.take(input.files ?? []);
  input.value = "";
}

/** For a picture pasted or dropped on the description box; false when the files hold none. */
defineExpose({ take: (files: Iterable<File> | undefined) => pictures.take(files) });
onBeforeUnmount(clear);
</script>

<template>
  <div class="jd-picture">
    <button v-if="!picture" type="button" class="repository-link-action icon-label" data-testid="jd-picture-choose" @click="chooser?.click()">
      <ImagePlus :size="14" aria-hidden="true" />{{ $t('从截图识别，也可以直接粘贴图片') }}
    </button>
    <input ref="chooser" type="file" accept="image/png,image/jpeg" hidden @change="choose" />
    <NoticePicture :name="picture?.name" :reading="reading" :read="read" :error="error" @recognize="recognize" @clear="clear" />
  </div>
</template>
