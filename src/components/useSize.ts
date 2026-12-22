import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'

/** Size in pixels of an element, kept up to date. */
export function useSize() {
  const element = ref<HTMLElement>()
  const size = reactive({ width: 0, height: 0 })
  const observer = new ResizeObserver(([entry]) => {
    if (entry) Object.assign(size, { width: entry.contentRect.width, height: entry.contentRect.height })
  })
  onMounted(() => element.value && observer.observe(element.value))
  onBeforeUnmount(() => observer.disconnect())
  return { element, size }
}

/** True on a large screen. Same limit as the `lg:` classes of the templates. */
export function useWideScreen() {
  const query = window.matchMedia('(width >= 64rem)')
  const wide = ref(query.matches)
  const onChange = () => (wide.value = query.matches)
  onMounted(() => query.addEventListener('change', onChange))
  onBeforeUnmount(() => query.removeEventListener('change', onChange))
  return wide
}
