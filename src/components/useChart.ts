import { computed } from 'vue'
import { readsChart, type Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import { chartChoice, showsChart } from '../settings/settings'
import { useSettings } from '../settings/useSettings'

/** The box of the approach chart, the same in every mode. `route`: the steps gone through at the moment shown. */
export function useChart(s: Scenario, route: () => Route) {
  const settings = useSettings()
  const useful = computed(() => readsChart(s, route()))
  const shown = computed({
    get: () => s.chart !== undefined && showsChart(settings.chart, useful.value),
    set: (show) => (settings.chart = chartChoice(show, useful.value)),
  })
  return { shown }
}
