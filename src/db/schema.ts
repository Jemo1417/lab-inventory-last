import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const inventoryItems = pgTable('inventory_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  lotNumber: text('lot_number').notNull(),
  storageTemp: text('storage_temp').notNull(),
  supplier: text('supplier').notNull(),
  quantity: integer('quantity').notNull(),
  minThreshold: integer('min_threshold').notNull(),
  expiryDate: text('expiry_date').notNull(),
  unit: text('unit').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  inventoryItems: many(inventoryItems),
}));

export const inventoryItemsRelations = relations(inventoryItems, ({ one }) => ({
  owner: one(users, {
    fields: [inventoryItems.userId],
    references: [users.id],
  }),
}));
