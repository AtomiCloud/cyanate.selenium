import type { FieldEvidence } from '../../../shared/domain/types/field-evidence.js';

export interface RestaurantField<T> {
  value: T;
  evidence: FieldEvidence[];
  inferred?: boolean;
}

export interface MenuItemSnapshot {
  name: RestaurantField<string>;
  description?: RestaurantField<string>;
  price?: RestaurantField<number>;
  currency?: RestaurantField<string>;
}

export interface MenuSectionSnapshot {
  title: RestaurantField<string>;
  items: MenuItemSnapshot[];
}

export interface MenuSnapshot {
  title: RestaurantField<string>;
  sections: MenuSectionSnapshot[];
}

export interface RestaurantSnapshot {
  name: RestaurantField<string>;
  phone?: RestaurantField<string>;
  website?: RestaurantField<string>;
  menus: MenuSnapshot[];
}
