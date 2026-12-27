<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  pernyataanService,
  documentService,
  studentWorkflowService,
  downloadFile,
  type PernyataanPrefill,
  type StudentWorkflowStatus,
} from '@/services/api.service';
import { notify } from '@/composables/useNotify';
import { extractErrorMessage } from '@/services/http';
import StatusBadge from '@/components/StatusBadge.vue';
import HostStrip from '@/components/host/HostStrip.vue';
import type { HostAction, HostVars } from '@/config/hostDialogs';

const router = useRouter();

const prefill = ref<PernyataanPrefill>({
  namaSiswa: '',
  kelasJurusan: '',
  namaOrtu: '',
  alamatSiswa: '',
  hpOrtu: '',
  hpSiswa: '',
  tempatPkl: '',
  tanggalPkl: '',
  tahunPelajaran: '',
});
const loading = ref(true);
const generating = ref(false);
const uploading = ref(false);
const generatedDocId = ref<string | null>(null);
const docs = ref<Array<{ id: string; type: string; status: string; title: string | null; note: string | null }>>([]);
const signedFile = ref<File | null>(null);
const workflow = ref<StudentWorkflowStatus | null>(null);

/** Aksi terakhir yang ditanggapi MC — null berarti masih kalimat pembuka halaman. */
const reaksi = ref<HostAction | null>(null);
/** Nama file yang dipilih, sengaja disimpan sendiri: `signedFile` dikosongkan
 *  setelah unggah berhasil, sementara kalimat MC sudah terlanjur menyebutnya. */
const namaFile = ref('');
const hostVars = computed<HostVars>(() => ({
  nama: prefill.value.namaSiswa || 'kamu',
  perusahaan: prefill.value.tempatPkl || 'perusahaan tujuanmu',
  namaFile: namaFile.value || 'filenya',
}));

// Form hanya boleh diisi saat siswa berada di Fase 2 (NON_PKL).
// Setelah fase berpindah (Fase 3+), tugas Fase 2 dianggap selesai dan terkunci.
const phaseLocked = computed(() => workflow.value?.effectivePhase !== 'NON_PKL');
const isBeforePhase2 = computed(() => {
  const p = workflow.value?.effectivePhase;
  return p === null || p === undefined || p === 'PRA_PKL';
});

/** Surat yang diunggah admin sudah DISETUJUI — tidak ada PR tersisa di halaman ini. */
const disahkan = computed(() => docs.value.some((d) => d.status === 'DISETUJUI'));

/**
 * Julie mengantar pulang: begitu pengesahan terbaca di status dokumen, siswa
 * dibawa kembali ke `/alur-pkl` — di sana tahap berikutnya (atau kartu tunggu
 * Fase 3) yang bicara. Jeda cukup untuk membaca satu kalimatnya; link manual
 * di kartu tetap ada supaya tidak ada navigasi yang memaksa.
 */
const sedangDiantar = ref(false);
watch(disahkan, (sah) => {
  // Hanya selama siswa masih tercatat di Fase 2. Setelah fase berpindah, kartu
  // terkunci yang berlaku dan tujuannya dashboard, bukan panggung kuis.
  if (!sah || phaseLocked.value || sedangDiantar.value) return;
  sedangDiantar.value = true;
  setTimeout(() => {
    void router.push({ name: 'student-workflow' });
  }, 2400);
});

const load = async (): Promise<void> => {
  loading.value = true;
  notify.clear();
  try {
    const [p, d, w] = await Promise.all([
      pernyataanService.prefill(),
      documentService.listMine(),
      studentWorkflowService.getStatus(),
    ]);
    prefill.value = { ...prefill.value, ...p };
    docs.value = d.filter((x) => x.type === 'SURAT_PERNYATAAN');
    if (docs.value.length > 0) generatedDocId.value = docs.value[0].id;
    workflow.value = w;
  } catch (e) {
    notify.error(extractErrorMessage(e));
  } finally {
    loading.value = false;
  }
};

const generate = async (): Promise<void> => {
  if (phaseLocked.value) return;
  // Semua data yang dicetak ke surat wajib terisi (sinkron dengan backend).
  if (!prefill.value?.namaOrtu?.trim()) {
    notify.error('Nama orang tua/wali wajib diisi.');
    return;
  }
  if (!prefill.value?.alamatSiswa?.trim()) {
    notify.error('Alamat siswa wajib diisi.');
    return;
  }
  if (!prefill.value?.hpOrtu?.trim()) {
    notify.error('No. HP orang tua/wali wajib diisi.');
    return;
  }
  if (!prefill.value?.hpSiswa?.trim()) {
    notify.error('No. HP siswa wajib diisi.');
    return;
  }
  generating.value = true;
  notify.clear();
  try {
    const result = await pernyataanService.generate({
      namaOrtu: prefill.value?.namaOrtu,
      alamatSiswa: prefill.value?.alamatSiswa,
      hpOrtu: prefill.value?.hpOrtu,
      hpSiswa: prefill.value?.hpSiswa,
    });
    generatedDocId.value = result.documentId;
    reaksi.value = 'buatSurat';
    notify.success('Surat Pernyataan PDF berhasil dibuat. Silakan unduh, print, tanda tangan di atas materai, lalu unggah kembali.');
    await load();
  } catch (e) {
    notify.error(extractErrorMessage(e));
  } finally {
    generating.value = false;
  }
};

const downloadPdf = async (): Promise<void> => {
  if (!generatedDocId.value) return;
  try {
    await downloadFile(`/documents/${generatedDocId.value}/download`, 'surat-pernyataan-pkl.pdf');
  } catch (e) {
    notify.error(extractErrorMessage(e));
  }
};

const onFileChange = (event: Event): void => {
  const input = event.target as HTMLInputElement;
  signedFile.value = input.files?.[0] ?? null;
  if (signedFile.value) {
    namaFile.value = signedFile.value.name;
    reaksi.value = 'pilihFile';
  }
};

const uploadSigned = async (): Promise<void> => {
  if (!signedFile.value || phaseLocked.value) return;
  uploading.value = true;
  reaksi.value = 'unggah';
  notify.clear();
  try {
    await documentService.upload('SURAT_PERNYATAAN', signedFile.value, 'Surat Pernyataan bermaterai (foto/scan)');
    notify.success('Surat Pernyataan bermaterai berhasil diunggah dan menunggu verifikasi admin.');
    signedFile.value = null;
    await load();
  } catch (e) {
    notify.error(extractErrorMessage(e));
  } finally {
    uploading.value = false;
  }
};

onMounted(load);
</script>

<template>
  <div class="space-y-6">
    <HostStrip
      v-if="!loading && !phaseLocked"
      :action="disahkan ? 'sahkan' : reaksi ?? undefined"
      :step-key="disahkan || reaksi ? undefined : 'surat-pernyataan'"
      :vars="hostVars"
    />

    <!-- Penguncian form di luar Fase 2 -->
    <div v-if="!loading && phaseLocked" class="rounded-lg border-l-4 border-l-blue-500 bg-blue-50 p-4">
      <p class="text-sm font-medium text-blue-800">
        <template v-if="isBeforePhase2">Form Surat Pernyataan terkunci.</template>
        <template v-else>Tugas Fase 2 (Surat Pernyataan) sudah selesai — form terkunci.</template>
      </p>
      <p class="mt-1 text-sm text-blue-700">
        <template v-if="isBeforePhase2">
          Surat Pernyataan hanya dapat diisi saat siswa berada di Fase 2 (masa pendaftaran ulang PKL).
        </template>
        <template v-else>
          Dokumen Surat Pernyataan Anda tetap dapat dilihat dan diunduh pada tabel status di bawah.
        </template>
      </p>
      <div v-if="!isBeforePhase2" class="mt-3">
        <RouterLink
          to="/"
          class="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          Kembali ke Dashboard
        </RouterLink>
      </div>
    </div>

    <div class="card space-y-5">
      <div>
        <h2 class="text-lg font-semibold text-ink-900">1. Buat Surat Pernyataan (PDF)</h2>
        <p class="mt-0.5 text-xs text-ink-500">
          Lengkapi data di bawah, buat PDF, lalu unduh, cetak, tanda tangani di atas materai, dan unggah kembali.
        </p>
      </div>

      <div v-if="loading" class="loading" />
      <template v-else>
        <!-- Ringkasan data otomatis -->
        <dl class="grid grid-cols-1 gap-3 rounded-lg bg-raise p-3.5 text-xs sm:grid-cols-3">
          <div>
            <dt class="text-ink-500">Nama Siswa/I</dt>
            <dd class="mt-0.5 font-semibold text-ink-900">{{ prefill.namaSiswa || '-' }}</dd>
          </div>
          <div>
            <dt class="text-ink-500">Kelas / Program Keahlian</dt>
            <dd class="mt-0.5 font-semibold text-ink-900">{{ prefill.kelasJurusan || '-' }}</dd>
          </div>
          <div>
            <dt class="text-ink-500">Tempat PKL</dt>
            <dd class="mt-0.5 font-semibold text-ink-900">{{ prefill.tempatPkl || '-' }}</dd>
          </div>
          <div>
            <dt class="text-ink-500">Tanggal PKL</dt>
            <dd class="mt-0.5 font-semibold text-ink-900">{{ prefill.tanggalPkl || '-' }}</dd>
          </div>
          <div>
            <dt class="text-ink-500">Tahun Pelajaran</dt>
            <dd class="mt-0.5 font-semibold text-ink-900">{{ prefill.tahunPelajaran || '-' }}</dd>
          </div>
        </dl>

        <!-- Input yang diisi siswa -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label class="label">Nama Orang Tua/Wali <span class="text-red-500">*</span></label>
            <input v-model="prefill.namaOrtu" class="input" placeholder="Nama lengkap orang tua/wali" :disabled="phaseLocked" />
          </div>
          <div>
            <label class="label">Alamat Siswa/I <span class="text-red-500">*</span></label>
            <input v-model="prefill.alamatSiswa" class="input" placeholder="Alamat lengkap saat ini" :disabled="phaseLocked" />
          </div>
          <div>
            <label class="label">No. HP Orang Tua/Wali <span class="text-red-500">*</span></label>
            <input v-model="prefill.hpOrtu" class="input" placeholder="08xxxxxxxxxx" :disabled="phaseLocked" />
          </div>
          <div>
            <label class="label">No. HP Siswa <span class="text-red-500">*</span></label>
            <input v-model="prefill.hpSiswa" class="input" placeholder="08xxxxxxxxxx" :disabled="phaseLocked" />
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <button v-if="!phaseLocked && !disahkan" class="btn-primary" :disabled="generating" @click="generate">
            {{ generating ? 'Membuat surat...' : 'Buat Surat (PDF)' }}
          </button>
          <button v-if="generatedDocId" class="btn-secondary" @click="downloadPdf">
            Unduh PDF
          </button>
        </div>
      </template>
    </div>

    <!-- Tugas selesai: Julie antar balik ke panggung, link manual tetap tersedia -->
    <div v-if="!loading && !phaseLocked && disahkan" class="card border-l-4 border-l-ok bg-ok-soft p-4">
      <p class="text-sm font-medium text-ok-800">Surat Pernyataan kamu sudah disahkan admin.</p>
      <p class="mt-1 text-sm text-ok-700">
        Tidak ada lagi yang perlu diunggah di halaman ini — sedang aku antarkan kembali ke Alur PKL.
      </p>
      <RouterLink :to="{ name: 'student-workflow' }" class="btn-primary mt-3 inline-flex">
        Kembali ke Alur PKL
      </RouterLink>
    </div>

    <div v-if="!loading && !phaseLocked && !disahkan" class="card space-y-4">
      <div>
        <h2 class="text-lg font-semibold text-ink-900">2. Unggah Surat Bermaterai</h2>
        <p class="mt-0.5 text-xs text-ink-500">
          Unggah foto/scan surat yang sudah ditandatangani di atas materai (PDF/JPG/PNG).
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <input
          class="input max-w-md flex-1"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          :disabled="!generatedDocId"
          @change="onFileChange"
        />
        <button class="btn-primary shrink-0" :disabled="uploading || !signedFile || !generatedDocId" @click="uploadSigned">
          {{ uploading ? 'Mengunggah...' : 'Unggah Surat' }}
        </button>
      </div>
    </div>

    <div class="card">
      <h2 class="mb-3 text-base font-semibold text-ink-900">Status Dokumen</h2>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Judul</th>
              <th>Status</th>
              <th>Catatan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in docs" :key="d.id">
              <td>{{ d.title ?? d.type }}</td>
              <td><StatusBadge :status="d.status" /></td>
              <td class="text-ink-500">{{ d.note ?? '-' }}</td>
            </tr>
            <tr v-if="docs.length === 0">
              <td colspan="3" class="py-6 text-center text-sm text-ink-400">Belum ada surat pernyataan.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
