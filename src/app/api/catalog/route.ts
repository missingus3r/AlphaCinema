import { parseCatalogQuery, queryCatalog } from '@/lib/catalog';
import { loadDb } from '@/lib/db';
import { countryFrom } from '@/lib/http';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const result = queryCatalog(await loadDb(), parseCatalogQuery(url.searchParams), countryFrom(url));
  return Response.json(result);
}
