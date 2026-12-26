/** People as GA4 would hold them: who, where, what, when. Reports are answered from this list.
 * Used by the unit tests and, behind the network, by the browser tests. */
export type Visit = { host: string; event: string; day: string; person: string; path?: string; link?: string; country?: string; region?: string; source?: string };
export function answerFrom(visits: Visit[]) {
  const field: Record<string, (visit: Visit) => string> = {
    hostName: (visit) => visit.host, eventName: (visit) => visit.event, pagePath: (visit) => visit.path ?? "/", linkUrl: (visit) => visit.link ?? "",
    country: (visit) => visit.country ?? "Japan", region: (visit) => visit.region ?? "(not set)", sessionSource: (visit) => visit.source ?? "(direct)", date: (visit) => visit.day.replaceAll("-", "")
  };
  const matches = (expression: any, visit: Visit): boolean => {
    if (expression.andGroup) return expression.andGroup.expressions.every((item: any) => matches(item, visit));
    if (expression.orGroup) return expression.orGroup.expressions.some((item: any) => matches(item, visit));
    const { fieldName, inListFilter, stringFilter } = expression.filter;
    const value = field[fieldName](visit);
    return inListFilter ? inListFilter.values.includes(value) : value.startsWith(stringFilter.value);
  };
  return (request: any) => {
    const rows = new Map<string, Set<string>>();
      for (const range of request.dateRanges) for (const visit of visits) {
      if (visit.day < range.startDate || visit.day > range.endDate || !matches(request.dimensionFilter, visit)) continue;
      const values = (request.dimensions ?? []).map(({ name }: { name: string }) => (field[name] ?? (() => "(not set)"))(visit));
      const name = JSON.stringify(request.dateRanges.length > 1 ? [...values, range.name] : values);
      rows.set(name, (rows.get(name) ?? new Set()).add(visit.person));
    }
    return { rows: [...rows].map(([name, persons]) => ({ dimensionValues: JSON.parse(name).map((value: string) => ({ value })), metricValues: [{ value: String(persons.size) }] })) };
  };
}
