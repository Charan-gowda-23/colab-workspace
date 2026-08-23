export type UserRole = 'student' | 'professional';

export interface UserProfile {
  id?: string;
  role: UserRole | null;
  name?: string;
  email?: string;
}