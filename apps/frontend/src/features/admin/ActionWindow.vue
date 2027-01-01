<script setup lang="ts">
import { nextTick, onMounted, useTemplateRef } from 'vue';
import UiModal from '../../shared/ui/UiModal.vue';
import type { useAction } from './use-action.js';

/** Explains an action and asks for what it needs; the slot adds fields. */
const {
  action,
  title,
  button,
  explains,
  hint = '',
  nameMax = 0,
  nameLabel = 'New name',
  danger,
  blocked,
} = defineProps<{
  action: Pick<ReturnType<typeof useAction>, 'state' | 'close' | 'submit' | 'clearError'>;
  title: string;
  button: string;
  explains: string;
  hint?: string | undefined;
  /** Asks for a name of at most this length. */
  nameMax?: number;
  nameLabel?: string;
  danger?: boolean | undefined;
  /** Something is missing or in the way, so it cannot be sent. */
  blocked?: boolean;
}>();
const name = defineModel<string>('name', { required: true });
defineSlots<{ default?(): unknown }>();

const formElement = useTemplateRef('formElement');
const nameField = useTemplateRef('nameField');
// Ready to type over; after the dialog, which takes the focus when it opens.
onMounted(() => {
  const input = nameField.value ?? formElement.value?.querySelector('input');
  if (input) input.select();
  else formElement.value?.querySelector('textarea')?.focus();
});

async function send() {
  await action.submit();
  // The clicked button was disabled, which drops the focus.
  await nextTick();
  const find = (selector: string) => formElement.value?.querySelector<HTMLElement>(selector);
  (find('[aria-invalid="true"]') ?? find('input, select, textarea'))?.focus();
}
</script>

<template>
  <UiModal :title="title" @close="action.close()">
    <form id="admin-action" ref="formElement" class="flex flex-col gap-4" @submit.prevent="send">
      <p>{{ explains }}</p>
      <p v-if="hint" class="text-ui-soft">{{ hint }}</p>
      <label v-if="nameMax > 0" class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">{{ nameLabel }}</span>
        <input
          ref="nameField"
          v-model="name"
          type="text"
          class="ui-input"
          required
          :maxlength="nameMax"
          autocomplete="off"
          :aria-invalid="action.state.fieldErrors.name !== undefined"
          aria-describedby="action-name-error"
          @input="action.clearError('name')"
        />
        <span id="action-name-error" class="text-[13px] text-ui-red empty:hidden" role="alert">{{
          action.state.fieldErrors.name
        }}</span>
      </label>
      <slot />
    </form>
    <template #footer>
      <!-- Here it is in sight however long the form is. -->
      <p v-if="action.state.error" class="ui-error w-full" role="alert">
        {{ action.state.error }}
      </p>
      <button type="button" class="ui-btn" @click="action.close()">Cancel</button>
      <button
        type="submit"
        form="admin-action"
        class="ui-btn"
        :class="danger ? 'ui-btn-danger' : 'ui-btn-primary'"
        :disabled="action.state.sending || blocked"
      >
        {{ action.state.sending ? 'Sending…' : button }}
      </button>
    </template>
  </UiModal>
</template>
