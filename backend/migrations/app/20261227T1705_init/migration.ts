#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/bb827b2e8c032cc55cae49c929e7e375477074a60d0df1a2c7fb599742268eab/contract';
import endContract from '../../snapshots/bb827b2e8c032cc55cae49c929e7e375477074a60d0df1a2c7fb599742268eab/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'Party',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('hostId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PartyPlayer',
        columns: [
          col('partyId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('playerId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('score', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['partyId', 'playerId'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'User',
        columns: [
          col('best_score', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('username', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'User',
        constraint: 'User_email_key',
        columns: ['email'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Party',
        index: 'Party_hostId_idx_05205577',
        columns: ['hostId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PartyPlayer',
        index: 'PartyPlayer_partyId_idx_e302b09d',
        columns: ['partyId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PartyPlayer',
        index: 'PartyPlayer_playerId_idx_710cf1aa',
        columns: ['playerId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Party',
        foreignKey: {
          name: 'Party_hostId_fkey',
          columns: ['hostId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PartyPlayer',
        foreignKey: {
          name: 'PartyPlayer_partyId_fkey',
          columns: ['partyId'],
          references: { schema: 'public', table: 'Party', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PartyPlayer',
        foreignKey: {
          name: 'PartyPlayer_playerId_fkey',
          columns: ['playerId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
