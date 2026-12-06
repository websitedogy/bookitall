import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'sub_editor_permissions' })
export class SubEditorPermission {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'permissions', type: 'jsonb', default: () => "'{}'::jsonb" })
  permissions!: Record<string, boolean>;
}
