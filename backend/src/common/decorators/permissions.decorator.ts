import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'sub_editor_permissions';
export const Permissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
