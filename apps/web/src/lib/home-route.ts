import { canCreateBookings, type Role } from '@detailing-admin/shared'

export function homeRouteFor(role: Role): { name: string } {
  return canCreateBookings(role) ? { name: 'booking' } : { name: 'employee' }
}
