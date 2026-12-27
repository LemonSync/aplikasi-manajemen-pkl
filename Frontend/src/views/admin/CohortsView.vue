<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { cohortService, type CohortRecord } from '@/services/api.service';
import { useCohortStore } from '@/stores/cohort.store';
import { extractErrorMessage } from '@/services/http';
import Modal from '@/components/Modal.vue';
import LoadingSpinner from '@/components/LoadingSpinner.vue';
import SkeletonTable from '@/components/SkeletonTable.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { confirmDialog } from '@/composables/useDialog';
import { notify } from '@/composables/useNotify';

const cohortStore = useCohortStore();
const cohorts = ref<CohortRecord[]>([]);
const loading = ref(true);
const saving = ref(false);

const showForm = ref(false);
const formName = ref('');
const formYear = ref('');
const formDesc = ref('');
const formStatus = ref('DRAFT');
const formOriginalStatus = ref('');
const editId = ref('');

const CLOSED_STATES = ['CLOSED', 'ARCHIVED'];

const load = async (): Promise<void> => {
  loading.value = true;
  try {
    const { items } = await cohortService.list();
    cohorts.value = items;
  } catch (e) {
    notify.error(extractErrorMessage(e));
  } finally {
    loading.value = false;
  }
};

const submit = async (): Promise<void> => {
  if (!formName.value) return;

  const isEdit = !!editId.value;
  const wasClosed = isEdit && CLOSED_STATES.includes(formOriginalStatus.value);
  const willClose = isEdit && CLOSED_STATES.includes(formStatus.value);

  if (!wasClosed && willClose) {
    const ok = await confirmDialog({
      title: 'Tutup Gelombang',
      message:
        `Tutup gelombang "${formName.value}"?\n\n` +
        'Akun siswa, ketua, dan DUDI gelombang ini dinonaktifkan.\n' +
        'Data absensi, nilai, dokumen, dan surat tetap tersimpan.\n\n' +
        'Bisa dibuka kembali — akun ikut dipulihkan.',
      confirmLabel: 'Tutup',
      danger: true,
    });
    if (!ok) return;
  } else if (wasClosed && !willClose) {
    const ok = await confirmDialog({
      title: 'Buka Kembali Gelombang',
      message: `Buka kembali gelombang "${formName.value}"? Akun yang dinonaktifkan akan dipulihkan.`,
      confirmLabel: 'Buka kembali',
    });
    if (!ok) return;
  }

  saving.value = true;
  notify.clear();
  try {
    if (editId.value) {
      const res = await cohortService.update(editId.value, {
        name: formName.value,
        academicYear: formYear.value || null,
        description: formDesc.value || null,
        status: formStatus.value,
      });
      if (willClose) {
        notify.success(`Gelombang ditutup. ${res.deactivatedUsers ?? 0} akun dinonaktifkan.`);
      } else if (wasClosed) {
        notify.success(`Gelombang dibuka. ${res.restoredUsers ?? 0} akun dipulihkan.`);
      } else {
        notify.success('Gelombang diupdate.');
      }
    } else {
      await cohortService.create({ name: formName.value, academicYear: formYear.value || null, description: formDesc.value || null });
      notify.success('Gelombang dibuat.');
    }
    resetForm();
    await load();
    await cohortStore.refresh();
  } catch (e) {
    notify.error(extractErrorMessage(e));
  } finally {
    saving.value = false;
  }
};

const edit = (c: CohortRecord): void => {
  editId.value = c.id;
  formName.value = c.name;
  formYear.value = c.academicYear ?? '';
  formDesc.value = c.description ?? '';
  formStatus.value = c.status;
  formOriginalStatus.value = c.status;
  showForm.value = true;
};

const resetForm = (): void => {
  editId.value = '';
  formName.value = '';
  formYear.value = '';
  formDesc.value = '';
  formStatus.value = 'DRAFT';
  formOriginalStatus.value = '';
  showForm.value = false;
};

const openCreate = (): void => {
  resetForm();
  showForm.value = true;
};

/** Tetapkan gelombang aktif global — hanya untuk gelombang OPEN. */
const setActive = async (c: CohortRecord): Promise<void> => {
  notify.clear();
  try {
    await cohortService.setActive(c.id);
    await cohortStore.refresh(c.id);
    notify.success(`"${c.name}" kini menjadi gelombang aktif.`);
    await load();
  } catch (e) {
    notify.error(extractErrorMessage(e));
  }
};

onMounted(load);
</script>

<template>
  <div class="space-y-5">
    <div class="card">
      <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold text-ink-900">Manajemen Gelombang PKL</h2>
          <p class="mt-0.5 text-xs text-ink-500">
            Gelombang aktif menjadi acuan utama data PKL. Hanya gelombang berstatus
            <span class="font-semibold text-ink-700">OPEN</span> yang dapat dijadikan gelombang aktif.
          </p>
        </div>
        <button class="btn-primary shrink-0" @click="openCreate">+ Tambah Gelombang</button>
      </div>

      <SkeletonTable v-if="loading" :rows="4" :cols="5" />
      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Nama Gelombang</th>
              <th>Tahun Akademik</th>
              <th>Status</th>
              <th>Gelombang Aktif</th>
              <th class="text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="c in cohorts"
              :key="c.id"
              :class="c.isActive ? 'bg-primary-50/40' : ''"
            >
              <td>
                <p class="font-semibold text-ink-900">{{ c.name }}</p>
                <p v-if="c.description" class="text-xs text-ink-500">{{ c.description }}</p>
              </td>
              <td>{{ c.academicYear ?? '-' }}</td>
              <td><StatusBadge :status="c.status" /></td>
              <td>
                <span v-if="c.isActive" class="badge bg-ok-soft text-ok">Aktif Global</span>
                <button
                  v-else-if="c.status === 'OPEN'"
                  class="text-xs font-semibold text-primary-600 hover:underline"
                  @click="setActive(c)"
                >
                  Jadikan Aktif
                </button>
                <span v-else class="text-xs text-ink-400" title="Ubah status ke OPEN terlebih dahulu">
                  Perlu status OPEN
                </span>
              </td>
              <td class="text-right">
                <button class="text-xs font-semibold text-primary-600 hover:underline" @click="edit(c)">
                  Edit
                </button>
              </td>
            </tr>
            <tr v-if="cohorts.length === 0">
              <td colspan="5" class="py-8 text-center text-sm text-ink-400">
                Belum ada gelombang. Klik "+ Tambah Gelombang" untuk memulai.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <Modal
      :open="showForm"
      :title="editId ? 'Edit Gelombang' : 'Gelombang Baru'"
      size="md"
      :busy="saving"
      @close="showForm = false"
    >
      <div class="space-y-4">
        <div><label class="label">Nama</label><input v-model="formName" class="input" placeholder="Gelombang 1" /></div>
        <div><label class="label">Tahun Akademik</label><input v-model="formYear" class="input" placeholder="2026/2027" /></div>
        <div><label class="label">Deskripsi</label><input v-model="formDesc" class="input" /></div>
        <div v-if="editId">
          <label class="label">Status Gelombang</label>
          <select v-model="formStatus" class="input">
            <option value="DRAFT">DRAFT — Persiapan (belum dibuka)</option>
            <option value="OPEN">OPEN — Dibuka / Berjalan</option>
            <option value="CLOSED">CLOSED — Ditutup (akun siswa/ketua/DUDI dinonaktifkan)</option>
            <option value="ARCHIVED">ARCHIVED — Diarsipkan</option>
          </select>
          <p class="mt-1.5 text-xs text-ink-500">
            Menutup atau mengarsipkan gelombang akan menonaktifkan akun siswa, ketua, dan DUDI terkait sementara.
          </p>
        </div>
      </div>
      <template #footer>
        <button class="btn-secondary" :disabled="saving" @click="showForm = false">Batal</button>
        <button class="btn-primary" :disabled="saving || !formName" @click="submit">
          <LoadingSpinner v-if="saving" inline />
          {{ saving ? 'Menyimpan…' : editId ? 'Update' : 'Simpan' }}
        </button>
      </template>
    </Modal>
  </div>
</template>
