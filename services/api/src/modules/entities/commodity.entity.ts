import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('commodities')
export class Commodity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'crop_id', type: 'uuid', nullable: true })
  cropId?: string;

  @Column({ length: 150 })
  name!: string;

  @Column({ length: 120, nullable: true })
  variety?: string;

  @Column({ length: 80, nullable: true })
  grade?: string;

  @Column({ name: 'standard_unit', length: 30, default: 'quintal' })
  standardUnit!: string;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
