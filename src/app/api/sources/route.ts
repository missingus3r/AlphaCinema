import { SOURCES } from '@/lib/sources';

export function GET() {
  return Response.json({ sources: SOURCES });
}
