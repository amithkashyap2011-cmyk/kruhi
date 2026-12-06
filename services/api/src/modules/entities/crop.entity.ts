import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('crops')
export class Crop {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 120 })
  name!: string;

  @Column({ name: 'local_name', length: 120, nullable: true })
  localName?: string;

  @Column({ name: 'scientific_name', length: 150, nullable: true })
  scientificName?: string;

  @Column({ length: 80, nullable: true })
  category?: string;

  @Column({ length: 120, nullable: true })
  variety?: string;

  @Column({ name: 'growing_season', length: 80, nullable: true })
  growingSeason?: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
