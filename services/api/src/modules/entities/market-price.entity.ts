import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('market_prices')
export class MarketPrice {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'mandi_id', type: 'uuid' })
  mandiId!: string;

  @Column({ name: 'commodity_id', type: 'uuid' })
  commodityId!: string;

  @Column({ name: 'price_date', type: 'date' })
  priceDate!: string;

  @Column({ name: 'min_price', type: 'numeric', precision: 14, scale: 2, nullable: true })
  minPrice?: string;

  @Column({ name: 'max_price', type: 'numeric', precision: 14, scale: 2, nullable: true })
  maxPrice?: string;

  @Column({ name: 'modal_price', type: 'numeric', precision: 14, scale: 2 })
  modalPrice!: string;

  @Column({ name: 'price_unit', length: 30, default: 'INR/quintal' })
  priceUnit!: string;

  @Column({ name: 'arrivals_quantity', type: 'numeric', precision: 14, scale: 3, nullable: true })
  arrivalsQuantity?: string;

  @Column({ name: 'arrivals_unit', length: 30, nullable: true, default: 'quintal' })
  arrivalsUnit?: string;

  @Column({ name: 'source_name', length: 150 })
  sourceName!: string;

  @Column({ name: 'source_record_id', length: 150, nullable: true })
  sourceRecordId?: string;

  @Column({ name: 'source_url', type: 'text', nullable: true })
  sourceUrl?: string;

  @Column({ name: 'verification_status', length: 30, default: 'pending' })
  verificationStatus!: string;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt?: Date;

  @Column({ name: 'verified_by', length: 254, nullable: true })
  verifiedBy?: string;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt?: Date;

  @Column({ name: 'reviewed_by', length: 254, nullable: true })
  reviewedBy?: string;

  @Column({ name: 'rejection_reason', type: 'text', nullable: true })
  rejectionReason?: string;

  @Column({ name: 'verification_note', type: 'text', nullable: true })
  verificationNote?: string;

  @Column({ name: 'observed_at', type: 'timestamptz', default: () => 'NOW()' })
  observedAt!: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
