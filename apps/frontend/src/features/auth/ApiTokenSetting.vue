<script setup lang="ts">
import { reactive, ref } from 'vue';
import {
  API_TOKEN_LIMIT,
  type ApiToken,
  type CreateApiTokenRequest,
  type CreatedApiToken,
} from '@orions-frontier/shared';
import { API_URL, apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import SettingRow from '../../shared/ui/SettingRow.vue';
import UiModal from '../../shared/ui/UiModal.vue';

const tokens = ref<ApiToken[]>([]);
const listError = ref<string | null>(null);
async function load() {
  try {
    tokens.value = await apiClient.get<ApiToken[]>('/me/api-tokens');
  } catch (cause) {
    listError.value = apiErrorMessage(cause, 'Could not load the API tokens');
  }
}
void load();

const creating = ref(false);
const form = reactive<CreateApiTokenRequest>({ name: '', password: '' });
const saving = ref(false);
const createError = ref<string | null>(null);
/** Only until the window closes; the server cannot show it again. */
const created = ref<CreatedApiToken | null>(null);
const copied = ref(false);

function closeCreate() {
  creating.value = false;
  created.value = null;
  copied.value = false;
  createError.value = null;
  form.name = '';
  form.password = '';
}

async function create() {
  saving.value = true;
  createError.value = null;
  try {
    created.value = await apiClient.post<CreatedApiToken>('/me/api-tokens', form);
    form.password = '';
    await load();
  } catch (cause) {
    createError.value = apiErrorMessage(cause, 'Could not create the token');
  } finally {
    saving.value = false;
  }
}

async function copy(token: string) {
  try {
    await navigator.clipboard.writeText(token);
    copied.value = true;
  } catch {
    // The browser refused; the token stays selectable.
  }
}

async function revoke(id: string) {
  listError.value = null;
  try {
    await apiClient.delete(`/me/api-tokens/${id}`);
  } catch (cause) {
    listError.value = apiErrorMessage(cause, 'Could not revoke the token');
  }
  await load();
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString();
</script>

<template>
  <div>
    <SettingRow title="API tokens">
      <template #hint>
        Let a tool read your game without your password. It cannot act for you or read your
        messages.
        <a
          :href="`${API_URL}/docs`"
          target="_blank"
          rel="noopener noreferrer"
          class="text-ui-cyan underline underline-offset-4"
          >API docs</a
        >
      </template>
      <button
        type="button"
        class="ui-btn h-8 shrink-0 px-3 text-xs"
        :disabled="tokens.length >= API_TOKEN_LIMIT"
        @click="creating = true"
      >
        New token
      </button>
    </SettingRow>
    <p v-if="listError" class="ui-error mb-3" role="alert">{{ listError }}</p>
    <ul v-if="tokens.length > 0" class="flex flex-col gap-2 pb-3">
      <li v-for="t in tokens" :key="t.id" class="flex items-center justify-between gap-4">
        <span class="flex min-w-0 flex-col">
          <span class="wrap-anywhere">{{ t.name }}</span>
          <span class="text-[13px] text-ui-muted">Valid until {{ formatDate(t.expiresAt) }}</span>
        </span>
        <button
          type="button"
          class="ui-btn h-8 px-3 text-xs"
          :aria-label="`Revoke ${t.name}`"
          @click="revoke(t.id)"
        >
          Revoke
        </button>
      </li>
    </ul>

    <UiModal v-if="creating" title="New API token" @close="closeCreate">
      <div v-if="created" class="flex flex-col gap-4">
        <p>Copy the token now. It is not shown again.</p>
        <code
          class="rounded-md border border-ui-line-strong bg-ui-card px-3 py-2 font-mono text-[13px] wrap-anywhere text-ui-bright select-all"
          >{{ created.token }}</code
        >
        <p class="text-[13px] text-ui-muted">
          Give it only to tools that run on your own device. Whoever has it can see what you see on
          the map.
        </p>
      </div>
      <form v-else id="create-api-token" class="flex flex-col gap-4" @submit.prevent="create">
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Name</span>
          <input
            v-model="form.name"
            type="text"
            class="ui-input"
            required
            maxlength="50"
            autocomplete="off"
            placeholder="Which tool is it for?"
          />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Your password</span>
          <input
            v-model="form.password"
            type="password"
            class="ui-input"
            required
            maxlength="128"
            autocomplete="current-password"
          />
        </label>
        <p v-if="createError" class="ui-error" role="alert">{{ createError }}</p>
        <p class="text-[13px] text-ui-muted">
          Valid for one year. Changing your password ends all your tokens.
        </p>
      </form>
      <template #footer>
        <template v-if="created">
          <button type="button" class="ui-btn" @click="closeCreate">Done</button>
          <button type="button" class="ui-btn ui-btn-primary" @click="copy(created.token)">
            {{ copied ? 'Copied' : 'Copy token' }}
          </button>
        </template>
        <template v-else>
          <button type="button" class="ui-btn" @click="closeCreate">Cancel</button>
          <button
            type="submit"
            form="create-api-token"
            class="ui-btn ui-btn-primary"
            :disabled="saving"
          >
            {{ saving ? 'Creating…' : 'Create token' }}
          </button>
        </template>
      </template>
    </UiModal>
  </div>
</template>
