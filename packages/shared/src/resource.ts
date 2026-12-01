import { z } from 'zod';

export const resourceKeys = [
  'carbon',
  'titanium',
  'hydrogenium',
  'kyber_crystal',
  'astatine',
] as const;

export const ResourceKeySchema = z.enum(resourceKeys);
export type ResourceKey = z.infer<typeof ResourceKeySchema>;

/** Amount per resource; a missing key means none. */
export const ResourceMapSchema = z.partialRecord(ResourceKeySchema, z.number());
export type ResourceMap = z.infer<typeof ResourceMapSchema>;

export type ResourceRarity = 'common' | 'rare' | 'epic';

export interface ResourceDefinition {
  key: ResourceKey;
  name: string;
  image: string;
  rarity: ResourceRarity;
}
