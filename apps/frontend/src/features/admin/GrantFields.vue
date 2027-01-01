<script setup lang="ts">
import { spacecrafts } from '@orions-frontier/game-config';
import { resourceKeys } from '@orions-frontier/shared';
import { resourceName } from '../../shared/lib/resources.js';

/** How much a grant gives, by resource and ship. */
const amounts = defineModel<Record<string, number | ''>>({ required: true });
const GROUPS = [
  { title: 'Resources', fields: resourceKeys.map((key) => ({ key, name: resourceName(key) })) },
  { title: 'Ships', fields: spacecrafts.map(({ key, name }) => ({ key, name })) },
];
</script>

<template>
  <fieldset v-for="group in GROUPS" :key="group.title">
    <legend class="pb-1.5 text-[13px] text-ui-soft">{{ group.title }}</legend>
    <div class="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
      <label v-for="field in group.fields" :key="field.key" class="flex flex-col gap-1 text-[13px]">
        {{ field.name }}
        <input
          v-model.number="amounts[field.key]"
          type="number"
          class="ui-input ui-num h-9 w-full"
          min="0"
          max="2147483647"
          step="1"
          placeholder="0"
        />
      </label>
    </div>
  </fieldset>
</template>
