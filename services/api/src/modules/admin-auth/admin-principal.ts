export interface AdminPrincipal {
  email: string;
  role: 'admin';
  issuedAt: number;
  expiresAt: number;
  tokenId: string;
}
