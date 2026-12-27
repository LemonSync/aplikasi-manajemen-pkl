import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { cohortService, pickActiveCohortId, type CohortRecord } from '@/services/api.service';

const STORAGE_KEY = 'activeCohortId';

/**
 * Store konteks gelombang global (Pinia).
 * Satu pemilih gelombang di header → semua menu membaca dari sini.
 * Default: gelombang berstatus OPEN; tersimpan di localStorage.
 */
export const useCohortStore = defineStore('cohort', () => {
  const cohorts = ref<CohortRecord[]>([]);
  const activeCohortId = ref<string>(localStorage.getItem(STORAGE_KEY) ?? '');
  const loaded = ref(false);
  const loading = ref(false);

  const selectableCohorts = computed<CohortRecord[]>(() =>
    cohorts.value.filter((c) => c.status !== 'CLOSED' && c.status !== 'ARCHIVED')
  );

  const activeCohort = computed<CohortRecord | null>(
    () => selectableCohorts.value.find((c) => c.id === activeCohortId.value) ?? null
  );

  /** Muat daftar gelombang sekali (idempoten) + pastikan pilihan valid. */
  const ensureLoaded = async (): Promise<void> => {
    if (loaded.value || loading.value) return;
    loading.value = true;
    try {
      const { items } = await cohortService.list();
      cohorts.value = items;
      if (!activeCohortId.value || !selectableCohorts.value.some((c) => c.id === activeCohortId.value)) {
        activeCohortId.value = pickActiveCohortId(selectableCohorts.value);
      }
      loaded.value = true;
    } finally {
      loading.value = false;
    }
  };

  watch(activeCohortId, (v) => {
    if (v) localStorage.setItem(STORAGE_KEY, v);
  });

  /**
   * Kembalikan pilihan ke default (gelombang aktif) — dipanggil tiap login
   * baru, supaya pilihan admin di sesi sebelumnya tidak terbawa.
   */
  const reset = (): void => {
    activeCohortId.value = '';
    localStorage.removeItem(STORAGE_KEY);
    cohorts.value = [];
    loaded.value = false;
    loading.value = false;
  };

  /** Muat ulang daftar gelombang & sinkronkan gelombang aktif global. */
  const refresh = async (selectId?: string): Promise<void> => {
    const { items } = await cohortService.list();
    cohorts.value = items;
    if (selectId && selectableCohorts.value.some((c) => c.id === selectId)) {
      activeCohortId.value = selectId;
    } else if (!activeCohortId.value || !selectableCohorts.value.some((c) => c.id === activeCohortId.value)) {
      activeCohortId.value = pickActiveCohortId(selectableCohorts.value);
    }
    loaded.value = true;
  };

  return { cohorts, selectableCohorts, activeCohortId, activeCohort, loaded, loading, ensureLoaded, refresh, reset };
});
