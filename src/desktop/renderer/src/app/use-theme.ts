import { onMounted, ref } from "vue";

export function useTheme() {
  const dark = ref(localStorage.getItem("coolto-theme") === "dark");

  function apply(): void {
    document.documentElement.classList.toggle("dark", dark.value);
  }

  function toggleTheme(): void {
    dark.value = !dark.value;
    localStorage.setItem("coolto-theme", dark.value ? "dark" : "light");
    apply();
  }

  onMounted(apply);
  return { dark, toggleTheme };
}
