<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { apiErrorMessage } from '../../shared/api/api-client.js';
import SettingRow from '../../shared/ui/SettingRow.vue';
import UiModal from '../../shared/ui/UiModal.vue';
import ApiTokenSetting from './ApiTokenSetting.vue';
import { useAuthStore } from './store.js';

const auth = useAuthStore();
// The admin's password comes from the server's environment and would be reset on its next start.
const isAdmin = computed(() => auth.user?.role === 'admin');

const form = reactive({ currentPassword: '', newPassword: '' });
const changing = ref(false);
const saving = ref(false);
const changed = ref(false);
const changeError = ref<string | null>(null);

function closeChange() {
  changing.value = false;
  form.currentPassword = '';
  form.newPassword = '';
  changeError.value = null;
}

async function change() {
  saving.value = true;
  changed.value = false;
  changeError.value = null;
  try {
    await auth.changePassword(form);
    changed.value = true;
    closeChange();
  } catch (cause) {
    changeError.value = apiErrorMessage(cause, 'Could not change the password');
  } finally {
    saving.value = false;
  }
}

const confirming = ref(false);
const deletePassword = ref('');
const deleting = ref(false);
const deleteError = ref<string | null>(null);

function closeConfirm() {
  confirming.value = false;
  deletePassword.value = '';
  deleteError.value = null;
}

async function remove() {
  deleting.value = true;
  deleteError.value = null;
  try {
    // App.vue leaves the game once the session is gone.
    await auth.deleteAccount(deletePassword.value);
  } catch (cause) {
    deleteError.value = apiErrorMessage(cause, 'Could not delete the account');
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <section>
    <div class="divide-y divide-ui-line">
      <SettingRow :title="auth.user?.username ?? ''" :hint="auth.user?.email" />
      <SettingRow
        v-if="isAdmin"
        title="Password"
        hint="Managed in the server's environment (ADMIN_PASSWORD)."
      />
      <template v-else>
        <SettingRow title="Password">
          <span class="flex items-center gap-3">
            <span role="status" class="text-[13px] text-ui-green">{{
              changed ? 'Changed' : ''
            }}</span>
            <button type="button" class="ui-btn h-8 px-3 text-xs" @click="changing = true">
              Change
            </button>
          </span>
        </SettingRow>
        <!-- A new password ends every API token, so the list starts over with the session. -->
        <ApiTokenSetting :key="auth.token ?? ''" />
        <SettingRow title="Delete account" hint="Stations, ships and messages are gone for good.">
          <button
            type="button"
            class="ui-btn ui-btn-danger h-8 px-3 text-xs"
            @click="confirming = true"
          >
            Delete
          </button>
        </SettingRow>
      </template>
    </div>

    <UiModal v-if="changing" title="Change password" @close="closeChange">
      <form id="change-password" class="flex flex-col gap-4" @submit.prevent="change">
        <!-- Tells password managers which entry to update. -->
        <input
          type="text"
          autocomplete="username"
          class="hidden"
          :value="auth.user?.email"
          readonly
          tabindex="-1"
        />
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Current password</span>
          <input
            v-model="form.currentPassword"
            type="password"
            class="ui-input"
            required
            maxlength="128"
            autocomplete="current-password"
          />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">New password</span>
          <input
            v-model="form.newPassword"
            type="password"
            class="ui-input"
            required
            minlength="12"
            maxlength="128"
            autocomplete="new-password"
            placeholder="At least 12 characters"
          />
        </label>
        <p v-if="changeError" class="ui-error" role="alert">{{ changeError }}</p>
        <p class="text-[13px] text-ui-muted">
          Every other device is logged out and every API token ends.
        </p>
      </form>
      <template #footer>
        <button type="button" class="ui-btn" @click="closeChange">Cancel</button>
        <button
          type="submit"
          form="change-password"
          class="ui-btn ui-btn-primary"
          :disabled="saving"
        >
          {{ saving ? 'Saving…' : 'Change password' }}
        </button>
      </template>
    </UiModal>

    <UiModal v-if="confirming" title="Delete account" @close="closeConfirm">
      <form id="delete-account" class="flex flex-col gap-4" @submit.prevent="remove">
        <p>
          This cannot be undone. All your stations, ships, resources and research are gone at once,
          and so are your messages and your logbook. You leave your alliance; if you founded it, the
          role passes on.
        </p>
        <p class="text-ui-soft">
          Combat reports of other players stay, with “Deleted commander” instead of your name.
        </p>
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Your password</span>
          <input
            v-model="deletePassword"
            type="password"
            class="ui-input"
            required
            maxlength="128"
            autocomplete="current-password"
          />
        </label>
        <p v-if="deleteError" class="ui-error" role="alert">{{ deleteError }}</p>
      </form>
      <template #footer>
        <button type="button" class="ui-btn" @click="closeConfirm">Keep my account</button>
        <button
          type="submit"
          form="delete-account"
          class="ui-btn ui-btn-danger"
          :disabled="deleting"
        >
          {{ deleting ? 'Deleting…' : 'Delete for good' }}
        </button>
      </template>
    </UiModal>
  </section>
</template>
