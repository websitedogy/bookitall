import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'sub_editor_profiles' })
export class SubEditorProfile {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'contact_phone', type: 'varchar', length: 20 })
  contactPhone!: string;
}
